import { z } from 'https://esm.sh/zod@3.24.2';
import { handleCors, jsonResponse, errorResponse } from '../_shared/cors.ts';
import { authenticateAndLoad, HttpError, logAiUsage } from '../_shared/auth.ts';
import { callOpenAIJson, wrapUntrustedData } from '../_shared/openai.ts';

const InputSchema = z.object({
  raw_text: z.string().min(10).max(20000),
});

const ExtractedContactSchema = z.object({
  full_name: z.string().nullable().default(null),
  job_title: z.string().nullable().default(null),
  email: z.string().nullable().default(null),
  phone: z.string().nullable().default(null),
  linkedin_url: z.string().nullable().default(null),
  instagram_url: z.string().nullable().default(null),
  telegram: z.string().nullable().default(null),
  whatsapp: z.string().nullable().default(null),
});

const ExtractedLeadSchema = z.object({
  company: z.object({
    name: z.string(),
    website: z.string().nullable().default(null),
    industry: z.string().nullable().default(null),
    country: z.string().nullable().default(null),
    company_size: z.string().nullable().default(null),
    description: z.string().nullable().default(null),
    linkedin_url: z.string().nullable().default(null),
    instagram_url: z.string().nullable().default(null),
    facebook_url: z.string().nullable().default(null),
    x_url: z.string().nullable().default(null),
    youtube_url: z.string().nullable().default(null),
    services_offered: z.string().nullable().default(null),
    products_sold: z.string().nullable().default(null),
    marketing_strategy: z.string().nullable().default(null),
    existing_creator_campaigns: z.string().nullable().default(null),
    lead_source: z.string().nullable().default(null),
  }),
  contacts: z.array(ExtractedContactSchema).default([]),
  inferred_needs: z.array(z.string()).default([]),
  collaboration_opportunities: z.array(z.string()).default([]),
  missing_fields: z.array(z.string()).default([]),
  field_confidence: z.record(z.enum(['high', 'medium', 'low'])).default({}),
  evidence: z.record(z.string()).default({}),
});

const OutputSchema = z.object({
  leads: z.array(ExtractedLeadSchema).min(1),
});

Deno.serve(async (req) => {
  const cors = handleCors(req);
  if (cors) return cors;

  const startedAt = Date.now();
  try {
    const { user, adminSupabase, businessProfile } = await authenticateAndLoad(req, 'ai-extract-lead');
    const body = InputSchema.parse(await req.json());

    const systemPrompt = `
You extract structured B2B lead data from messy raw research text.
If the text contains multiple distinct companies, return one item per company in "leads".
Rules:
- Normalize URLs (include https://) and social handles.
- Split contact full names and job titles cleanly.
- NEVER fill a company or contact field without direct evidence in the text; leave unknown fields null and list them in missing_fields.
- Put the exact supporting quote/snippet from the text in evidence[field_name].
- Set field_confidence[field_name] to "high", "medium", or "low".
- Put any reasoned assumptions (not directly stated) in inferred_needs or collaboration_opportunities — never inside company fields.
Return JSON: { "leads": [ { "company": {...}, "contacts": [...], "inferred_needs": [...], "collaboration_opportunities": [...], "missing_fields": [...], "field_confidence": {...}, "evidence": {...} } ] }
`.trim();

    const userPrompt = `
User Business Profile (for relevance context only):
${JSON.stringify(businessProfile ?? {})}

Raw Research Text:
${wrapUntrustedData('RAW_RESEARCH', body.raw_text)}
`.trim();

    const result = await callOpenAIJson({
      systemPrompt,
      userPrompt,
      schema: OutputSchema,
      temperature: 0.1,
    });

    await logAiUsage(adminSupabase, {
      userId: user.id,
      functionName: 'ai-extract-lead',
      model: result.model,
      tokensIn: result.tokensIn,
      tokensOut: result.tokensOut,
      latencyMs: Date.now() - startedAt,
    });

    return jsonResponse(result.data);
  } catch (err) {
    const status = err instanceof HttpError ? err.status : 400;
    return errorResponse(err instanceof Error ? err.message : 'Extraction failed', status);
  }
});
