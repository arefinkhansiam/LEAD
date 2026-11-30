import { z } from 'https://esm.sh/zod@3.24.2';
import { handleCors, jsonResponse, errorResponse } from '../_shared/cors.ts';
import { authenticateAndLoad, HttpError, logAiUsage } from '../_shared/auth.ts';
import { callOpenAIJson, wrapUntrustedData } from '../_shared/openai.ts';

const InputSchema = z.object({
  company_id: z.string().uuid(),
  followup_type: z.enum(['first', 'second', 'final']),
  channel: z.enum(['email', 'instagram', 'linkedin', 'telegram', 'whatsapp']).optional(),
});

const OutputSchema = z.object({
  subject: z.string().nullable().default(null),
  body: z.string(),
  angle_used: z.string(),
  personalization_notes: z.array(z.string()).default([]),
});

Deno.serve(async (req) => {
  const cors = handleCors(req);
  if (cors) return cors;

  const startedAt = Date.now();
  try {
    const { user, supabase, adminSupabase, businessProfile } = await authenticateAndLoad(
      req,
      'ai-generate-followup'
    );
    const { company_id, followup_type, channel } = InputSchema.parse(await req.json());

    const [{ data: company, error: compErr }, { data: sentMessages }, { data: convMessages }] =
      await Promise.all([
        supabase.from('companies').select('*').eq('id', company_id).single(),
        supabase
          .from('outreach_messages')
          .select('*')
          .eq('company_id', company_id)
          .eq('status', 'sent')
          .order('sent_at', { ascending: true }),
        supabase
          .from('conversation_messages')
          .select('*')
          .eq('company_id', company_id)
          .order('occurred_at', { ascending: true }),
      ]);

    if (compErr || !company) throw new HttpError('Company not found', 404);

    if (['converted_won', 'not_interested', 'lost'].includes(company.status)) {
      throw new HttpError(
        `Cannot generate a follow-up for a lead in status "${company.status}".`,
        400
      );
    }

    const hasInboundReply = (convMessages ?? []).some((m) => m.direction === 'inbound');
    if (hasInboundReply || company.replies_received_count > 0) {
      return jsonResponse({
        route_to_reply_assistant: true,
        reason:
          'This lead has already replied. Use the Conversation & Reply Assistant instead of a no-response follow-up.',
      });
    }

    const targetChannel = channel ?? company.primary_channel ?? 'email';
    const lastSent = (sentMessages ?? [])[(sentMessages ?? []).length - 1];
    const daysSinceLast = lastSent?.sent_at
      ? Math.max(0, Math.round((Date.now() - new Date(lastSent.sent_at).getTime()) / 86_400_000))
      : null;

    const kindMap = {
      first: 'followup_1',
      second: 'followup_2',
      final: 'followup_final',
    } as const;

    const typeRules = {
      first: 'First Follow-up: gentle bump, short, adds ONE new piece of value. Vary opener from previous message.',
      second:
        'Second Follow-up: completely DIFFERENT angle or relevant idea/example from the saved Business Profile. Never repeat prior wording.',
      final:
        'Final Follow-up: polite close-the-loop message with an easy opt-out and zero guilt-tripping.',
    };

    const systemPrompt = `
Generate a ${followup_type} follow-up draft for channel "${targetChannel}".
${typeRules[followup_type]}
CRITICAL: You are given ALL prior sent messages below. You MUST NOT repeat the same opener, phrasing, or angle used in any prior message.
Respect channel word limits and never invent case studies or pricing not in the Business Profile.
Return JSON: { "subject": string|null, "body": string, "angle_used": string, "personalization_notes": string[] }
`.trim();

    const userPrompt = `
User Business Profile:
${JSON.stringify(businessProfile ?? {})}

Company:
${wrapUntrustedData('COMPANY', JSON.stringify(company))}

Follow-ups sent so far: ${company.followups_sent_count}
Days since last contact: ${daysSinceLast ?? 'unknown'}

ALL Prior Sent Messages (DO NOT REPEAT):
${wrapUntrustedData(
  'PRIOR_MESSAGES',
  JSON.stringify(
    (sentMessages ?? []).map((m) => ({
      channel: m.channel,
      kind: m.kind,
      subject: m.subject,
      body: m.body,
      sent_at: m.sent_at,
    }))
  )
)}
`.trim();

    const result = await callOpenAIJson({
      systemPrompt,
      userPrompt,
      schema: OutputSchema,
      temperature: 0.45,
    });

    const kind = kindMap[followup_type];
    const { data: prevVersions } = await supabase
      .from('outreach_messages')
      .select('version')
      .eq('company_id', company_id)
      .eq('channel', targetChannel)
      .eq('kind', kind)
      .order('version', { ascending: false })
      .limit(1);

    const nextVer = ((prevVersions?.[0]?.version as number | undefined) ?? 0) + 1;

    const { data: saved, error: insErr } = await supabase
      .from('outreach_messages')
      .insert({
        user_id: user.id,
        company_id,
        contact_id: lastSent?.contact_id ?? null,
        channel: targetChannel,
        kind,
        subject: targetChannel === 'email' ? result.data.subject : null,
        body: result.data.body,
        version: nextVer,
        is_selected: true,
        status: 'draft',
        generation_meta: {
          angle_used: result.data.angle_used,
          personalization_notes: result.data.personalization_notes,
        },
      })
      .select()
      .single();

    if (insErr) throw insErr;

    await logAiUsage(adminSupabase, {
      userId: user.id,
      functionName: 'ai-generate-followup',
      model: result.model,
      tokensIn: result.tokensIn,
      tokensOut: result.tokensOut,
      latencyMs: Date.now() - startedAt,
    });

    return jsonResponse({ message: saved, route_to_reply_assistant: false });
  } catch (err) {
    const status = err instanceof HttpError ? err.status : 400;
    return errorResponse(err instanceof Error ? err.message : 'Follow-up generation failed', status);
  }
});
