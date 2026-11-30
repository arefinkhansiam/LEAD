import { z } from 'https://esm.sh/zod@3.24.2';
import { handleCors, jsonResponse, errorResponse } from '../_shared/cors.ts';
import { authenticateAndLoad, HttpError, logAiUsage } from '../_shared/auth.ts';
import { AI_MODELS, callOpenAIJson, wrapUntrustedData } from '../_shared/openai.ts';

const InputSchema = z.object({
  message_id: z.string().uuid(),
  action: z.enum(['shorter', 'friendlier', 'more_professional']),
});

const OutputSchema = z.object({
  subject: z.string().nullable().default(null),
  body: z.string(),
});

Deno.serve(async (req) => {
  const cors = handleCors(req);
  if (cors) return cors;

  const startedAt = Date.now();
  try {
    const { user, supabase, adminSupabase } = await authenticateAndLoad(req, 'ai-rewrite-message');
    const { message_id, action } = InputSchema.parse(await req.json());

    const { data: msg, error: msgErr } = await supabase
      .from('outreach_messages')
      .select('*')
      .eq('id', message_id)
      .single();

    if (msgErr || !msg) throw new HttpError('Message not found', 404);

    const instructionMap = {
      shorter: 'Make this message noticeably shorter and punchier while keeping all facts and the single CTA.',
      friendlier: 'Make this message warmer and more conversational without hype or filler.',
      more_professional: 'Make this message more polished and executive-ready without stiff corporate jargon.',
    };

    const result = await callOpenAIJson({
      model: AI_MODELS.REWRITE,
      systemPrompt: `Rewrite the outreach draft. ${instructionMap[action]} Preserve every factual claim and the exact CTA. Do not add new facts or pricing. Return JSON: { "subject": string|null, "body": string }`,
      userPrompt: wrapUntrustedData(
        'DRAFT_MESSAGE',
        JSON.stringify({ channel: msg.channel, subject: msg.subject, body: msg.body })
      ),
      schema: OutputSchema,
      temperature: 0.35,
    });

    const { data: prevVersions } = await supabase
      .from('outreach_messages')
      .select('version')
      .eq('company_id', msg.company_id)
      .eq('channel', msg.channel)
      .eq('kind', msg.kind)
      .order('version', { ascending: false })
      .limit(1);

    const nextVer = ((prevVersions?.[0]?.version as number | undefined) ?? msg.version) + 1;

    const { data: saved, error: insErr } = await supabase
      .from('outreach_messages')
      .insert({
        user_id: user.id,
        company_id: msg.company_id,
        contact_id: msg.contact_id,
        channel: msg.channel,
        kind: msg.kind,
        subject: result.data.subject ?? msg.subject,
        body: result.data.body,
        version: nextVer,
        parent_message_id: msg.id,
        is_selected: true,
        status: 'draft',
        generation_meta: {
          ...(msg.generation_meta ?? {}),
          rewrite_action: action,
        },
      })
      .select()
      .single();

    if (insErr) throw insErr;

    await logAiUsage(adminSupabase, {
      userId: user.id,
      functionName: 'ai-rewrite-message',
      model: result.model,
      tokensIn: result.tokensIn,
      tokensOut: result.tokensOut,
      latencyMs: Date.now() - startedAt,
    });

    return jsonResponse({ message: saved });
  } catch (err) {
    const status = err instanceof HttpError ? err.status : 400;
    return errorResponse(err instanceof Error ? err.message : 'Rewrite failed', status);
  }
});
