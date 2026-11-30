import { z } from 'https://esm.sh/zod@3.24.2';
import { handleCors, jsonResponse, errorResponse } from '../_shared/cors.ts';
import { authenticateAndLoad, HttpError, logAiUsage } from '../_shared/auth.ts';
import { callOpenAIJson, wrapUntrustedData } from '../_shared/openai.ts';

const InputSchema = z.object({
  conversation_id: z.string().uuid(),
  message_id: z.string().uuid(),
});

const OutputSchema = z.object({
  analysis: z.object({
    meaning: z.string(),
    interest_level: z.enum(['none', 'low', 'medium', 'high']),
    intent: z.enum([
      'pricing_request',
      'info_request',
      'scheduling',
      'objection',
      'not_interested',
      'referral',
      'out_of_office',
      'unclear',
    ]),
    questions: z.array(z.string()).default([]),
    objections: z.array(z.string()).default([]),
    information_needed: z.array(z.string()).default([]),
    sentiment: z.enum(['positive', 'neutral', 'skeptical', 'negative']),
    risks: z.array(z.string()).default([]),
    best_next_step: z.string(),
    suggested_status: z.enum([
      'reply_received',
      'interested',
      'negotiation',
      'meeting_scheduled',
      'converted_won',
      'not_interested',
      'lost',
      'followup_required',
    ]),
  }),
  updated_rolling_summary: z.string(),
});

Deno.serve(async (req) => {
  const cors = handleCors(req);
  if (cors) return cors;

  const startedAt = Date.now();
  try {
    const { user, supabase, adminSupabase, businessProfile } = await authenticateAndLoad(
      req,
      'ai-analyze-reply'
    );
    const { conversation_id, message_id } = InputSchema.parse(await req.json());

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
    const targetMsg = allMsgs.find((m) => m.id === message_id) ?? allMsgs[allMsgs.length - 1];
    if (!targetMsg) throw new HttpError('Inbound message not found', 404);

    const systemPrompt = `
Analyze the latest client reply in the context of the ENTIRE conversation thread, company record, and user's Business Profile.
Never treat the reply in isolation.
Identify:
- meaning (plain-English summary of what the client is saying)
- interest_level (none | low | medium | high)
- intent (pricing_request | info_request | scheduling | objection | not_interested | referral | out_of_office | unclear)
- questions[] (every explicit or implicit question asked)
- objections[] (any pushback or concern)
- information_needed[] (what info we need to send or ask for)
- sentiment (positive | neutral | skeptical | negative)
- risks[]
- best_next_step
- suggested_status
Also output updated_rolling_summary: a concise factual summary of the full conversation so far (preserving all key facts, questions, and commitments).
`.trim();

    const userPrompt = `
User Business Profile:
${JSON.stringify(businessProfile ?? {})}

Company:
${wrapUntrustedData('COMPANY', JSON.stringify(company ?? {}))}

Latest Company Analysis:
${JSON.stringify(analyses?.[0] ?? {})}

Previous Rolling Summary:
${wrapUntrustedData('SUMMARY', conv.summary ?? 'None yet.')}

Conversation Thread (${recentMsgs.length} recent messages):
${wrapUntrustedData(
  'THREAD',
  JSON.stringify(
    recentMsgs.map((m) => ({
      direction: m.direction,
      occurred_at: m.occurred_at,
      body: m.body,
    }))
  )
)}

Target Latest Reply to Analyze:
${wrapUntrustedData('TARGET_REPLY', targetMsg.body)}
`.trim();

    const result = await callOpenAIJson({
      systemPrompt,
      userPrompt,
      schema: OutputSchema,
      temperature: 0.2,
    });

    await Promise.all([
      supabase
        .from('conversation_messages')
        .update({ analysis: result.data.analysis })
        .eq('id', targetMsg.id),
      supabase
        .from('conversations')
        .update({
          summary: result.data.updated_rolling_summary,
          summary_updated_at: new Date().toISOString(),
        })
        .eq('id', conversation_id),
    ]);

    await logAiUsage(adminSupabase, {
      userId: user.id,
      functionName: 'ai-analyze-reply',
      model: result.model,
      tokensIn: result.tokensIn,
      tokensOut: result.tokensOut,
      latencyMs: Date.now() - startedAt,
    });

    return jsonResponse({
      analysis: result.data.analysis,
      summary: result.data.updated_rolling_summary,
    });
  } catch (err) {
    const status = err instanceof HttpError ? err.status : 400;
    return errorResponse(err instanceof Error ? err.message : 'Reply analysis failed', status);
  }
});
