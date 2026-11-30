import { supabase } from './supabase';
import { companyNameSimilarity, normalizeDomain } from './utils';
import { channelToSentStatus } from './constants';
import type {
  Company,
  Contact,
  LeadStatus,
  OutreachChannel,
  OutreachMessage,
  ProvenanceState,
} from '@/types/database';

export interface NewContactInput {
  full_name: string;
  job_title?: string | null;
  email?: string | null;
  phone?: string | null;
  linkedin_url?: string | null;
  instagram_url?: string | null;
  telegram?: string | null;
  whatsapp?: string | null;
  is_primary?: boolean;
  notes?: string | null;
}

export interface NewLeadInput {
  name: string;
  website?: string | null;
  industry?: string | null;
  country?: string | null;
  company_size?: string | null;
  description?: string | null;
  linkedin_url?: string | null;
  instagram_url?: string | null;
  facebook_url?: string | null;
  x_url?: string | null;
  youtube_url?: string | null;
  services_offered?: string | null;
  products_sold?: string | null;
  marketing_strategy?: string | null;
  existing_creator_campaigns?: string | null;
  potential_requirements?: string | null;
  collaboration_opportunities?: string | null;
  notes?: string | null;
  lead_source?: string | null;
  status?: LeadStatus;
  primary_channel?: OutreachChannel | null;
  raw_research_input?: string | null;
  field_provenance?: Record<string, ProvenanceState>;
  contacts?: NewContactInput[];
  tagIds?: string[];
}

export interface DuplicateMatch {
  company: Company;
  reason: string;
}

export async function findDuplicateCompanies(
  userId: string,
  candidate: { name: string; website?: string | null; emails?: string[] }
): Promise<DuplicateMatch[]> {
  const domain = normalizeDomain(candidate.website);
  const emails = (candidate.emails ?? []).map((e) => e.trim().toLowerCase()).filter(Boolean);

  const { data: allCompanies } = await supabase
    .from('companies')
    .select('*')
    .eq('user_id', userId)
    .is('archived_at', null);

  const matches = new Map<string, DuplicateMatch>();

  for (const comp of (allCompanies as Company[]) ?? []) {
    if (domain && comp.domain && comp.domain === domain) {
      matches.set(comp.id, { company: comp, reason: `Same domain (${domain})` });
      continue;
    }
    const sim = companyNameSimilarity(candidate.name, comp.name);
    if (sim >= 0.85) {
      matches.set(comp.id, {
        company: comp,
        reason: `Similar company name (${Math.round(sim * 100)}% match)`,
      });
    }
  }

  if (emails.length > 0) {
    const { data: matchedContacts } = await supabase
      .from('contacts')
      .select('company_id, email')
      .eq('user_id', userId)
      .in('email', emails);

    for (const mc of matchedContacts ?? []) {
      const comp = ((allCompanies as Company[]) ?? []).find((c) => c.id === mc.company_id);
      if (comp && !matches.has(comp.id)) {
        matches.set(comp.id, { company: comp, reason: `Matching contact email (${mc.email})` });
      }
    }
  }

  return Array.from(matches.values());
}

export async function createLeadWithRelations(userId: string, input: NewLeadInput): Promise<Company> {
  const domain = normalizeDomain(input.website);
  const { data: company, error } = await supabase
    .from('companies')
    .insert({
      user_id: userId,
      name: input.name.trim(),
      website: input.website?.trim() || null,
      domain,
      industry: input.industry?.trim() || null,
      country: input.country?.trim() || null,
      company_size: input.company_size?.trim() || null,
      description: input.description?.trim() || null,
      linkedin_url: input.linkedin_url?.trim() || null,
      instagram_url: input.instagram_url?.trim() || null,
      facebook_url: input.facebook_url?.trim() || null,
      x_url: input.x_url?.trim() || null,
      youtube_url: input.youtube_url?.trim() || null,
      services_offered: input.services_offered?.trim() || null,
      products_sold: input.products_sold?.trim() || null,
      marketing_strategy: input.marketing_strategy?.trim() || null,
      existing_creator_campaigns: input.existing_creator_campaigns?.trim() || null,
      potential_requirements: input.potential_requirements?.trim() || null,
      collaboration_opportunities: input.collaboration_opportunities?.trim() || null,
      notes: input.notes?.trim() || null,
      lead_source: input.lead_source?.trim() || null,
      status: input.status ?? 'new_lead',
      primary_channel: input.primary_channel ?? null,
      raw_research_input: input.raw_research_input ?? null,
      field_provenance: input.field_provenance ?? {},
    })
    .select()
    .single();

  if (error || !company) throw error ?? new Error('Failed to create company');

  const validContacts = (input.contacts ?? []).filter((c) => c.full_name.trim());
  if (validContacts.length > 0) {
    const hasPrimary = validContacts.some((c) => c.is_primary);
    await supabase.from('contacts').insert(
      validContacts.map((c, idx) => ({
        user_id: userId,
        company_id: company.id,
        full_name: c.full_name.trim(),
        job_title: c.job_title?.trim() || null,
        email: c.email?.trim().toLowerCase() || null,
        phone: c.phone?.trim() || null,
        linkedin_url: c.linkedin_url?.trim() || null,
        instagram_url: c.instagram_url?.trim() || null,
        telegram: c.telegram?.trim() || null,
        whatsapp: c.whatsapp?.trim() || null,
        is_primary: hasPrimary ? Boolean(c.is_primary) : idx === 0,
        notes: c.notes?.trim() || null,
      }))
    );
  }

  if (input.tagIds && input.tagIds.length > 0) {
    await supabase.from('lead_tags').insert(
      input.tagIds.map((tagId) => ({
        company_id: company.id,
        tag_id: tagId,
        user_id: userId,
      }))
    );
  }

  await supabase.from('activities').insert({
    user_id: userId,
    company_id: company.id,
    type: 'lead_created',
    description: `Lead "${company.name}" created${input.lead_source ? ` via ${input.lead_source}` : ''}`,
    metadata: { status: company.status },
  });

  return company as Company;
}

export async function mergeLeadIntoExisting(
  userId: string,
  existing: Company,
  incoming: NewLeadInput
): Promise<Company> {
  const updates: Partial<Company> = {};
  const fillIfEmpty = (key: keyof Company, val: string | null | undefined) => {
    if (!existing[key] && val?.trim()) {
      (updates as Record<string, unknown>)[key] = val.trim();
    }
  };

  fillIfEmpty('website', incoming.website);
  fillIfEmpty('industry', incoming.industry);
  fillIfEmpty('country', incoming.country);
  fillIfEmpty('company_size', incoming.company_size);
  fillIfEmpty('description', incoming.description);
  fillIfEmpty('linkedin_url', incoming.linkedin_url);
  fillIfEmpty('instagram_url', incoming.instagram_url);
  fillIfEmpty('services_offered', incoming.services_offered);
  fillIfEmpty('marketing_strategy', incoming.marketing_strategy);

  if (incoming.notes?.trim()) {
    updates.notes = existing.notes
      ? `${existing.notes}\n\n--- Merged Note ---\n${incoming.notes.trim()}`
      : incoming.notes.trim();
  }

  if (Object.keys(updates).length > 0) {
    await supabase.from('companies').update(updates).eq('id', existing.id);
  }

  const validContacts = (incoming.contacts ?? []).filter((c) => c.full_name.trim());
  if (validContacts.length > 0) {
    const { data: existingContacts } = await supabase
      .from('contacts')
      .select('email, full_name')
      .eq('company_id', existing.id);

    const existingEmails = new Set(
      ((existingContacts as Contact[]) ?? [])
        .map((c) => c.email?.toLowerCase())
        .filter(Boolean)
    );

    const newContacts = validContacts.filter(
      (c) => !c.email || !existingEmails.has(c.email.toLowerCase())
    );

    if (newContacts.length > 0) {
      await supabase.from('contacts').insert(
        newContacts.map((c) => ({
          user_id: userId,
          company_id: existing.id,
          full_name: c.full_name.trim(),
          job_title: c.job_title?.trim() || null,
          email: c.email?.trim().toLowerCase() || null,
          phone: c.phone?.trim() || null,
          linkedin_url: c.linkedin_url?.trim() || null,
          instagram_url: c.instagram_url?.trim() || null,
          telegram: c.telegram?.trim() || null,
          whatsapp: c.whatsapp?.trim() || null,
          is_primary: false,
        }))
      );
    }
  }

  await supabase.from('activities').insert({
    user_id: userId,
    company_id: existing.id,
    type: 'lead_updated',
    description: `Merged duplicate submission for "${incoming.name}" into existing record`,
    metadata: {},
  });

  const { data: refreshed } = await supabase
    .from('companies')
    .select('*')
    .eq('id', existing.id)
    .single();
  return (refreshed as Company) ?? existing;
}

export async function markOutreachAsSent(params: {
  userId: string;
  company: Company;
  message: OutreachMessage;
  channel: OutreachChannel;
  sentAtIso: string;
  nextFollowupIso?: string | null;
}) {
  const { userId, company, message, channel, sentAtIso, nextFollowupIso } = params;
  const isFollowup =
    message.kind === 'followup_1' ||
    message.kind === 'followup_2' ||
    message.kind === 'followup_final';

  // 1. Mark outreach_messages row sent
  const { error: msgErr } = await supabase
    .from('outreach_messages')
    .update({ status: 'sent', sent_at: sentAtIso, channel })
    .eq('id', message.id);
  if (msgErr) throw msgErr;

  // 2. Find or create conversation for (company_id, channel)
  let { data: conv } = await supabase
    .from('conversations')
    .select('*')
    .eq('company_id', company.id)
    .eq('channel', channel)
    .maybeSingle();

  if (!conv) {
    const { data: newConv, error: convErr } = await supabase
      .from('conversations')
      .insert({
        user_id: userId,
        company_id: company.id,
        contact_id: message.contact_id,
        channel,
        status: 'active',
      })
      .select()
      .single();
    if (convErr) throw convErr;
    conv = newConv;
  }

  // 3. Insert outbound conversation_messages
  await supabase.from('conversation_messages').insert({
    user_id: userId,
    conversation_id: conv.id,
    company_id: company.id,
    direction: 'outbound',
    body: message.subject ? `Subject: ${message.subject}\n\n${message.body}` : message.body,
    occurred_at: sentAtIso,
    source: 'ai_draft_sent',
    outreach_message_id: message.id,
  });

  // 4. Update company counters, last_contacted_at, primary_channel, and status
  const nextStatus: LeadStatus = isFollowup
    ? 'followup_sent'
    : channelToSentStatus(channel);

  await supabase
    .from('companies')
    .update({
      messages_sent_count: (company.messages_sent_count ?? 0) + 1,
      followups_sent_count: isFollowup
        ? (company.followups_sent_count ?? 0) + 1
        : company.followups_sent_count ?? 0,
      last_contacted_at: sentAtIso,
      primary_channel: company.primary_channel ?? channel,
      status: nextStatus,
    })
    .eq('id', company.id);

  // 5. Log activities
  await supabase.from('activities').insert({
    user_id: userId,
    company_id: company.id,
    type: 'message_sent',
    description: `Marked ${channel} ${message.kind.replace('_', ' ')} as sent`,
    metadata: { message_id: message.id, channel, kind: message.kind },
    occurred_at: sentAtIso,
  });

  if (company.status !== nextStatus) {
    await supabase.from('activities').insert({
      user_id: userId,
      company_id: company.id,
      type: 'status_changed',
      description: `Status changed from ${company.status} to ${nextStatus}`,
      metadata: { from: company.status, to: nextStatus },
      occurred_at: sentAtIso,
    });
  }

  // 6. Schedule next follow-up if requested
  if (nextFollowupIso) {
    const seq = (company.followups_sent_count ?? 0) + (isFollowup ? 2 : 1);
    const fType = seq === 1 ? 'first' : seq === 2 ? 'second' : seq >= 3 ? 'final' : 'custom';
    await supabase.from('followups').insert({
      user_id: userId,
      company_id: company.id,
      conversation_id: conv.id,
      due_at: nextFollowupIso,
      sequence_number: seq,
      type: fType,
      status: 'scheduled',
    });

    await supabase.from('activities').insert({
      user_id: userId,
      company_id: company.id,
      type: 'followup_scheduled',
      description: `Follow-up #${seq} scheduled for ${new Date(nextFollowupIso).toLocaleDateString()}`,
      metadata: { due_at: nextFollowupIso, sequence_number: seq },
    });
  }
}
