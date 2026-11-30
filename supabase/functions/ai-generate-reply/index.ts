import { z } from 'https://esm.sh/zod@3.24.2';
import { handleCors, jsonResponse, errorResponse } from '../_shared/cors.ts';
import { authenticateAndLoad, HttpError, logAiUsage } from '../_shared/auth.ts';
import { callOpenAIJson, wrapUntrustedData } from '../_shared/openai.ts';

const InputSchema = z.object({
  conversation_id: z.string().uuid(),
  previous_draft: z.string().optional(),
});

const OutputSchema = z.object({
  subject: z.string().nullable().default(null),
  body: z.string(),
  questions_addressed: z.array(z.string()).default([]),
  personalization_notes: z.array(z.string()).default([]),
});

Deno.serve(async (req) => {
  const cors = handleCors(req);
  if (cors) return cors;

  const startedAt = Date.now();
  try {
    const { user, supabase, adminSupabase, businessProfile } = await authenticateAndLoad(
      req,
      'ai-generate-reply'
    );
    const { conversation_id, previous_draft } = InputSchema.parse(await req.json());

    const [{ data: conv, error: convErr }, { data: messages }] = await Promise.all([
      supabase.from('conversations').select('*').eq('id', conversation_id).single(),
      supabase
        .from('conversation_messages')
        .select('*')
        .eq('conversation_id', conversation_id)
        .order('occurred_at', { ascending: true }),
    ]);

    if (convErr || !conv) throw new HttpError('Conversation not found', 404);

    const [{ data: company }, { data: analyses }] = await Promise.all([
      supabase.from('companies').select('*').eq('id', conv.company_id).single(),
      supabase
        .from('ai_analyses')
        .select('*')
        .eq('company_id', conv.company_id)
        .order('version', { ascending: false })
        .limit(1),
    ]);

    const allMsgs = messages ?? [];
    const recentMsgs = allMsgs.length > 10 ? allMsgs.slice(-10) : allMsgs;
    const latestInbound = [...allMsgs].reverse().find((m) => m.direction === 'inbound');

    const systemPrompt = `
Draft the next reply in an ongoing conversation for channel "${conv.channel}".
Rules:
- Read the ENTIRE thread and rolling summary. Never repeat info already sent in earlier outbound messages.
- Answer EVERY question asked by the client.
- Address each objection calmly and honestly.
- Reference earlier messages naturally.
- Use ONLY saved services and pricing from the Business Profile. If pricing_info is empty/null and the client asks for pricing, state that pricing depends on scope and offer to share a tailored breakdown on a quick call or ask 1-2 scoping questions — NEVER invent numbers.
- End with exactly ONE clear next step.
${
  previous_draft
    ? `- REGENERATION: Produce a materially different wording/approach from: "${previous_draft.slice(0, 400)}"`
    : ''
}
Return JSON: { "subject": string|null, "body": string, "questions_addressed": string[], "personalization_notes": string[] }
`.trim();

    const userPrompt = `
User Business Profile:
${JSON.stringify(businessProfile ?? {})}

Company:
${wrapUntrustedData('COMPANY', JSON.stringify(company ?? {}))}

Latest Company Analysis:
${JSON.stringify(analyses?.[0] ?? {})}

Rolling Summary:
${wrapUntrustedData('SUMMARY', conv.summary ?? 'None.')}

Recent Messages:
${wrapUntrustedData(
  'THREAD',
  JSON.stringify(
    recentMsgs.map((m) => ({
      direction: m.direction,
      occurred_at: m.occurred_at,
      body: m.body,
      analysis: m.analysis,
    }))
  )
)}

Latest Inbound Analysis:
${JSON.stringify(latestInbound?.analysis ?? {})}
`.trim();

    const result = await callOpenAIJson({
      systemPrompt,
      userPrompt,
      schema: OutputSchema,
      temperature: previous_draft ? 0.6 : 0.35,
    });

    const { data: prevDrafts } = await supabase
      .from('outreach_messages')
      .select('version')
      .eq('company_id', conv.company_id)
      .eq('channel', conv.channel)
      .eq('kind', 'reply')
      .order('version', { ascending: false })
      .limit(1);

    const nextVer = ((prevDrafts?.[0]?.version as number | undefined) ?? 0) + 1;

    const { data: saved, error: insErr } = await supabase
      .from('outreach_messages')
      .insert({
        user_id: user.id,
        company_id: conv.company_id,
        contact_id: conv.contact_id,
        channel: conv.channel,
        kind: 'reply',
        subject: conv.channel === 'email' ? result.data.subject : null,
        body: result.data.body,
        version: nextVer,
        is_selected: true,
        status: 'draft',
        generation_meta: {
          personalization_notes: result.data.personalization_notes,
          questions_addressed: result.data.questions_addressed,
        },
      })
      .select()
      .single();

    if (insErr) throw insErr;

    await logAiUsage(adminSupabase, {
      userId: user.id,
      functionName: 'ai-generate-reply',
      model: result.model,
      tokensIn: result.tokensIn,
      tokensOut: result.tokensOut,
      latencyMs: Date.now() - startedAt,
    });

    return jsonResponse({ message: saved });
  } catch (err) {
    const status = err instanceof HttpError ? err.status : 400;
    return errorResponse(err instanceof Error ? err.message : 'Reply generation failed', status);
  }
});
