import { z } from 'https://esm.sh/zod@3.24.2';
import { handleCors, jsonResponse, errorResponse } from '../_shared/cors.ts';
import { authenticateAndLoad, HttpError, logAiUsage } from '../_shared/auth.ts';
import { callOpenAIJson, wrapUntrustedData } from '../_shared/openai.ts';

const InputSchema = z.object({
  company_id: z.string().uuid(),
  contact_id: z.string().uuid().nullable().optional(),
  objective: z.string().max(500).optional(),
  channel: z.enum(['email', 'instagram', 'linkedin', 'telegram', 'whatsapp']).optional(),
  previous_body: z.string().optional(),
});

const OutputSchema = z.object({
  email: z.object({
    subject: z.string(),
    alt_subjects: z.array(z.string()).min(2).max(2),
    body: z.string(),
    personalization_notes: z.array(z.string()),
  }),
  instagram: z.object({
    body: z.string(),
    personalization_notes: z.array(z.string()),
  }),
  linkedin: z.object({
    body: z.string(),
    connection_note: z.string(),
    personalization_notes: z.array(z.string()),
  }),
  telegram: z.object({
    body: z.string(),
    personalization_notes: z.array(z.string()),
  }),
  whatsapp: z.object({
    body: z.string(),
    personalization_notes: z.array(z.string()),
  }),
});

Deno.serve(async (req) => {
  const cors = handleCors(req);
  if (cors) return cors;

  const startedAt = Date.now();
  try {
    const { user, supabase, adminSupabase, businessProfile } = await authenticateAndLoad(
      req,
      'ai-generate-message'
    );
    const body = InputSchema.parse(await req.json());

    const [{ data: company, error: compErr }, { data: contacts }, { data: analyses }] =
      await Promise.all([
        supabase.from('companies').select('*').eq('id', body.company_id).single(),
        supabase.from('contacts').select('*').eq('company_id', body.company_id),
        supabase
          .from('ai_analyses')
          .select('*')
          .eq('company_id', body.company_id)
          .order('version', { ascending: false })
          .limit(1),
      ]);

    if (compErr || !company) throw new HttpError('Company not found', 404);

    const selectedContact =
      (contacts ?? []).find((c) => c.id === body.contact_id) ??
      (contacts ?? []).find((c) => c.is_primary) ??
      (contacts ?? [])[0] ??
      null;

    const latestAnalysis = analyses?.[0] ?? null;

    const systemPrompt = `
Generate personalized first-outreach drafts across all 5 channels (email, instagram, linkedin, telegram, whatsapp).
Rules:
- Use ONLY verified facts from the company record, analysis, and the user's saved Business Profile.
- If pricing_info is empty in Business Profile, NEVER quote prices or numbers.
- If case_studies is empty, NEVER mention case studies.
- Email: subject + 2 alt_subjects + body (70-130 words) + signature if saved.
- Instagram DM: <=60 words, casual, direct.
- LinkedIn: <=90 words, professional + connection_note <=280 chars.
- Telegram: <=60 words, direct.
- WhatsApp: <=60 words, polite.
- Each channel includes personalization_notes[] listing the exact true facts used.
${
  body.previous_body
    ? `- REGENERATION: The new draft MUST differ materially in opener, angle, and phrasing from: "${body.previous_body.slice(0, 400)}"`
    : ''
}
`.trim();

    const userPrompt = `
User Business Profile:
${JSON.stringify(businessProfile ?? {})}

Objective: ${body.objective || 'Start a relevant conversation and book a brief intro call'}

Company:
${wrapUntrustedData('COMPANY', JSON.stringify(company))}

Target Contact:
${wrapUntrustedData('CONTACT', JSON.stringify(selectedContact))}

Latest AI Analysis:
${JSON.stringify(latestAnalysis ?? {})}
`.trim();

    const result = await callOpenAIJson({
      systemPrompt,
      userPrompt,
      schema: OutputSchema,
      temperature: body.previous_body ? 0.65 : 0.4,
    });

    const channelsToSave: Array<'email' | 'instagram' | 'linkedin' | 'telegram' | 'whatsapp'> =
      body.channel
        ? [body.channel]
        : ['email', 'instagram', 'linkedin', 'telegram', 'whatsapp'];

    const savedMessages = [];
    for (const ch of channelsToSave) {
      const { data: prevMsgs } = await supabase
        .from('outreach_messages')
        .select('version')
        .eq('company_id', body.company_id)
        .eq('channel', ch)
        .eq('kind', 'first_outreach')
        .order('version', { ascending: false })
        .limit(1);

      const nextVer = ((prevMsgs?.[0]?.version as number | undefined) ?? 0) + 1;
      const chData = result.data[ch];

      const { data: inserted, error: insErr } = await supabase
        .from('outreach_messages')
        .insert({
          user_id: user.id,
          company_id: body.company_id,
          contact_id: selectedContact?.id ?? null,
          channel: ch,
          kind: 'first_outreach',
          subject: ch === 'email' ? result.data.email.subject : null,
          body: chData.body,
          version: nextVer,
          is_selected: true,
          status: 'draft',
          generation_meta: {
            personalization_notes: chData.personalization_notes,
            ...(ch === 'email' ? { alt_subjects: result.data.email.alt_subjects } : {}),
            ...(ch === 'linkedin' ? { connection_note: result.data.linkedin.connection_note } : {}),
            objective: body.objective ?? null,
          },
        })
        .select()
        .single();

      if (!insErr && inserted) savedMessages.push(inserted);
    }

    await supabase.from('activities').insert({
      user_id: user.id,
      company_id: body.company_id,
      type: 'message_generated',
      description: `Generated ${channelsToSave.length === 1 ? channelsToSave[0] : 'multi-channel'} outreach draft`,
      metadata: { channels: channelsToSave },
    });

    await logAiUsage(adminSupabase, {
      userId: user.id,
      functionName: 'ai-generate-message',
      model: result.model,
      tokensIn: result.tokensIn,
      tokensOut: result.tokensOut,
      latencyMs: Date.now() - startedAt,
    });

    return jsonResponse({ messages: savedMessages });
  } catch (err) {
    const status = err instanceof HttpError ? err.status : 400;
    return errorResponse(err instanceof Error ? err.message : 'Message generation failed', status);
  }
});
