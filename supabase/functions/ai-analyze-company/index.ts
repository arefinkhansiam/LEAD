import { z } from 'https://esm.sh/zod@3.24.2';
import { handleCors, jsonResponse, errorResponse } from '../_shared/cors.ts';
import { authenticateAndLoad, HttpError, logAiUsage } from '../_shared/auth.ts';
import { callOpenAIJson, wrapUntrustedData } from '../_shared/openai.ts';

const InputSchema = z.object({
  company_id: z.string().uuid(),
});

const ClaimSchema = z.object({
  statement: z.string(),
  source_field: z.string().optional(),
  rationale: z.string().optional(),
});

const ChannelCheckSchema = z.object({
  status: z.enum(['yes', 'no', 'unknown']),
  evidence: z.string(),
});

const AnalysisOutputSchema = z.object({
  overview: z.object({
    summary: z.string(),
    industry: z.string(),
    business_model: z.string(),
    target_customers: z.string(),
    verified: z.array(ClaimSchema).default([]),
    assumptions: z.array(ClaimSchema).default([]),
  }),
  marketing: z.object({
    promotion_channels: z.string(),
    influencer: ChannelCheckSchema,
    affiliate: ChannelCheckSchema,
    creator_campaigns: ChannelCheckSchema,
    podcast: ChannelCheckSchema,
    short_form_video: ChannelCheckSchema,
    verified: z.array(ClaimSchema).default([]),
    assumptions: z.array(ClaimSchema).default([]),
  }),
  opportunities: z.object({
    matching_services: z.array(z.string()).default([]),
    problems_solved: z.array(z.string()).default([]),
    why_needed: z.string(),
    strongest_collaboration: z.string(),
    verified: z.array(ClaimSchema).default([]),
    assumptions: z.array(ClaimSchema).default([]),
  }),
  decision_maker: z.object({
    best_role: z.string(),
    best_channel: z.enum(['email', 'instagram', 'linkedin', 'telegram', 'whatsapp']),
    matching_contact_id: z.string().nullable().default(null),
    matching_contact_name: z.string().nullable().default(null),
    rationale: z.string(),
    verified: z.array(ClaimSchema).default([]),
    assumptions: z.array(ClaimSchema).default([]),
  }),
  outreach_strategy: z.object({
    angle: z.string(),
    recommended_channel: z.enum(['email', 'instagram', 'linkedin', 'telegram', 'whatsapp']),
    selling_points: z.array(z.string()).default([]),
    objections: z.array(z.object({ objection: z.string(), handling: z.string() })).default([]),
    recommended_cta: z.string(),
    verified: z.array(ClaimSchema).default([]),
    assumptions: z.array(ClaimSchema).default([]),
  }),
  score_breakdown: z.object({
    business_relevance: z.number().min(0).max(25),
    service_compatibility: z.number().min(0).max(25),
    potential_demand: z.number().min(0).max(20),
    contact_availability: z.number().min(0).max(15),
    collaboration_potential: z.number().min(0).max(15),
    confidence: z.enum(['high', 'medium', 'low']),
    how_to_improve: z.array(z.string()).default([]),
  }),
  score_explanation: z.string(),
  missing_info: z.array(z.string()).default([]),
});

Deno.serve(async (req) => {
  const cors = handleCors(req);
  if (cors) return cors;

  const startedAt = Date.now();
  try {
    const { user, supabase, adminSupabase, businessProfile } = await authenticateAndLoad(
      req,
      'ai-analyze-company'
    );
    const { company_id } = InputSchema.parse(await req.json());

    const [{ data: company, error: compErr }, { data: contacts }, { data: prevAnalyses }] =
      await Promise.all([
        supabase.from('companies').select('*').eq('id', company_id).single(),
        supabase.from('contacts').select('*').eq('company_id', company_id),
        supabase
          .from('ai_analyses')
          .select('version')
          .eq('company_id', company_id)
          .order('version', { ascending: false })
          .limit(1),
      ]);

    if (compErr || !company) {
      throw new HttpError('Company not found', 404);
    }

    const systemPrompt = `
Analyze the lead company against the user's Business Profile across 6 sections:
A. overview (summary, industry, business_model, target_customers, verified[], assumptions[])
B. marketing (promotion_channels, influencer/affiliate/creator_campaigns/podcast/short_form_video each with status yes|no|unknown and evidence, verified[], assumptions[])
C. opportunities (matching_services[], problems_solved[], why_needed, strongest_collaboration, verified[], assumptions[])
D. decision_maker (best_role, best_channel, matching_contact_id, matching_contact_name, rationale, verified[], assumptions[])
E. outreach_strategy (angle, recommended_channel, selling_points[3], objections[{objection,handling}], recommended_cta, verified[], assumptions[])
F. score_breakdown (business_relevance 0-25, service_compatibility 0-25, potential_demand 0-20, contact_availability 0-15, collaboration_potential 0-15, confidence high|medium|low, how_to_improve[]), score_explanation, missing_info[].

Every claim in verified[] MUST cite source_field. Every claim in assumptions[] MUST give a 1-line rationale.
`.trim();

    const userPrompt = `
User Business Profile:
${JSON.stringify(businessProfile ?? {})}

Company Record:
${wrapUntrustedData('COMPANY', JSON.stringify(company))}

Contacts:
${wrapUntrustedData('CONTACTS', JSON.stringify(contacts ?? []))}
`.trim();

    const result = await callOpenAIJson({
      systemPrompt,
      userPrompt,
      schema: AnalysisOutputSchema,
      temperature: 0.2,
    });

    const sb = result.data.score_breakdown;
    let computedScore = Math.round(
      sb.business_relevance +
        sb.service_compatibility +
        sb.potential_demand +
        sb.contact_availability +
        sb.collaboration_potential
    );
    computedScore = Math.max(0, Math.min(100, computedScore));

    // Cap score if key data is missing
    const hasContacts = (contacts ?? []).length > 0;
    const hasCoreInfo = Boolean(company.description || company.website || company.services_offered);
    let capped = false;
    let confidence = sb.confidence;
    if (!hasContacts || !hasCoreInfo) {
      if (computedScore > 55) {
        computedScore = 55;
        capped = true;
      }
      confidence = 'low';
    }

    const finalBreakdown = {
      ...sb,
      confidence,
      capped_due_to_missing_data: capped,
    };

    const verifiedFacts = [
      ...result.data.overview.verified,
      ...result.data.marketing.verified,
      ...result.data.opportunities.verified,
      ...result.data.decision_maker.verified,
      ...result.data.outreach_strategy.verified,
    ];
    const assumptions = [
      ...result.data.overview.assumptions,
      ...result.data.marketing.assumptions,
      ...result.data.opportunities.assumptions,
      ...result.data.decision_maker.assumptions,
      ...result.data.outreach_strategy.assumptions,
    ];

    const nextVersion = ((prevAnalyses?.[0]?.version as number | undefined) ?? 0) + 1;

    const { data: savedAnalysis, error: saveErr } = await supabase
      .from('ai_analyses')
      .insert({
        user_id: user.id,
        company_id,
        version: nextVersion,
        overview: result.data.overview,
        marketing: result.data.marketing,
        opportunities: result.data.opportunities,
        decision_maker: result.data.decision_maker,
        outreach_strategy: result.data.outreach_strategy,
        score: computedScore,
        score_breakdown: finalBreakdown,
        score_explanation: result.data.score_explanation,
        verified_facts: verifiedFacts,
        assumptions,
        missing_info: result.data.missing_info,
        model: result.model,
        tokens_used: result.tokensIn + result.tokensOut,
      })
      .select()
      .single();

    if (saveErr) throw saveErr;

    await supabase.from('companies').update({ lead_score: computedScore }).eq('id', company_id);

    await supabase.from('activities').insert({
      user_id: user.id,
      company_id,
      type: 'analysis_run',
      description: `AI analysis v${nextVersion} completed (Score: ${computedScore}/100)`,
      metadata: { analysis_id: savedAnalysis.id, score: computedScore, version: nextVersion },
    });

    await logAiUsage(adminSupabase, {
      userId: user.id,
      functionName: 'ai-analyze-company',
      model: result.model,
      tokensIn: result.tokensIn,
      tokensOut: result.tokensOut,
      latencyMs: Date.now() - startedAt,
    });

    return jsonResponse({ analysis: savedAnalysis });
  } catch (err) {
    const status = err instanceof HttpError ? err.status : 400;
    return errorResponse(err instanceof Error ? err.message : 'Analysis failed', status);
  }
});
