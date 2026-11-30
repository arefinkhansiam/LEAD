-- LeadFlow AI — Initial PostgreSQL Schema & Row Level Security
-- Multi-tenant SaaS CRM for AI-assisted client acquisition

-- Extensions
create extension if not exists pgcrypto;
create extension if not exists pg_trgm;

-- ============================================================================
-- ENUMS
-- ============================================================================

create type public.lead_status as enum (
  'new_lead',
  'researching',
  'ready_to_contact',
  'email_sent',
  'instagram_dm_sent',
  'linkedin_dm_sent',
  'telegram_message_sent',
  'contacted',
  'followup_required',
  'followup_sent',
  'no_response',
  'reply_received',
  'interested',
  'negotiation',
  'meeting_scheduled',
  'converted_won',
  'not_interested',
  'lost'
);

create type public.outreach_channel as enum (
  'email',
  'instagram',
  'linkedin',
  'telegram',
  'whatsapp'
);

create type public.outreach_kind as enum (
  'first_outreach',
  'followup_1',
  'followup_2',
  'followup_final',
  'reply'
);

create type public.outreach_status as enum (
  'draft',
  'sent'
);

create type public.conversation_status as enum (
  'active',
  'paused',
  'closed'
);

create type public.message_direction as enum (
  'outbound',
  'inbound'
);

create type public.message_source as enum (
  'ai_draft_sent',
  'manual',
  'pasted_reply'
);

create type public.followup_type as enum (
  'first',
  'second',
  'final',
  'custom'
);

create type public.followup_status as enum (
  'scheduled',
  'completed',
  'skipped'
);

create type public.activity_type as enum (
  'lead_created',
  'lead_updated',
  'analysis_run',
  'message_generated',
  'message_sent',
  'reply_received',
  'status_changed',
  'followup_scheduled',
  'followup_completed',
  'note_added',
  'contact_added',
  'tag_added',
  'import'
);

-- ============================================================================
-- UPDATED_AT TRIGGER FUNCTION
-- ============================================================================

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ============================================================================
-- TABLES
-- ============================================================================

-- 1. profiles
create table public.profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  full_name text,
  avatar_url text,
  timezone text not null default 'America/New_York',
  theme text not null default 'dark' check (theme in ('dark', 'light')),
  onboarding_completed boolean not null default false,
  default_followup_intervals jsonb not null default '[3, 7, 14]'::jsonb,
  ai_preferences jsonb not null default '{"analysis_model":"gpt-4o","rewrite_model":"gpt-4o-mini","creativity":"balanced","message_length":"medium"}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- 2. business_profiles
create table public.business_profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  business_name text not null default '',
  website text,
  description text,
  services jsonb not null default '[]'::jsonb,
  industries text[] not null default '{}',
  achievements text,
  portfolio_links jsonb not null default '[]'::jsonb,
  case_studies jsonb not null default '[]'::jsonb,
  pricing_info text,
  contact_info jsonb not null default '{}'::jsonb,
  communication_style text,
  target_client_profile text,
  sender_name text,
  sender_title text,
  default_language text not null default 'en-US',
  signature text,
  preset_type text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_business_profiles_updated_at
  before update on public.business_profiles
  for each row execute function public.set_updated_at();

-- 2b. business_profile_versions (for revert history)
create table public.business_profile_versions (
  id uuid primary key default gen_random_uuid(),
  business_profile_id uuid not null references public.business_profiles(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  version_number integer not null,
  snapshot jsonb not null,
  created_at timestamptz not null default now()
);

-- 3. companies (leads)
create table public.companies (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  website text,
  domain text,
  industry text,
  country text,
  company_size text,
  description text,
  linkedin_url text,
  instagram_url text,
  facebook_url text,
  x_url text,
  youtube_url text,
  services_offered text,
  products_sold text,
  marketing_strategy text,
  existing_creator_campaigns text,
  potential_requirements text,
  collaboration_opportunities text,
  notes text,
  lead_source text,
  status public.lead_status not null default 'new_lead',
  lost_reason text,
  lead_score integer check (lead_score is null or (lead_score >= 0 and lead_score <= 100)),
  last_contacted_at timestamptz,
  next_followup_at timestamptz,
  primary_channel public.outreach_channel,
  messages_sent_count integer not null default 0,
  replies_received_count integer not null default 0,
  followups_sent_count integer not null default 0,
  raw_research_input text,
  field_provenance jsonb not null default '{}'::jsonb,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_companies_updated_at
  before update on public.companies
  for each row execute function public.set_updated_at();

-- 4. contacts
create table public.contacts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  company_id uuid not null references public.companies(id) on delete cascade,
  full_name text not null,
  job_title text,
  email text,
  phone text,
  linkedin_url text,
  instagram_url text,
  telegram text,
  whatsapp text,
  other_links jsonb not null default '{}'::jsonb,
  is_primary boolean not null default false,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_contacts_updated_at
  before update on public.contacts
  for each row execute function public.set_updated_at();

-- 5. ai_analyses
create table public.ai_analyses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  company_id uuid not null references public.companies(id) on delete cascade,
  version integer not null default 1,
  overview jsonb not null default '{}'::jsonb,
  marketing jsonb not null default '{}'::jsonb,
  opportunities jsonb not null default '{}'::jsonb,
  decision_maker jsonb not null default '{}'::jsonb,
  outreach_strategy jsonb not null default '{}'::jsonb,
  score integer not null check (score >= 0 and score <= 100),
  score_breakdown jsonb not null default '{}'::jsonb,
  score_explanation text,
  verified_facts jsonb not null default '[]'::jsonb,
  assumptions jsonb not null default '[]'::jsonb,
  missing_info jsonb not null default '[]'::jsonb,
  model text,
  tokens_used integer,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_ai_analyses_updated_at
  before update on public.ai_analyses
  for each row execute function public.set_updated_at();

-- 6. outreach_messages
create table public.outreach_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  company_id uuid not null references public.companies(id) on delete cascade,
  contact_id uuid references public.contacts(id) on delete set null,
  channel public.outreach_channel not null,
  kind public.outreach_kind not null default 'first_outreach',
  subject text,
  body text not null,
  version integer not null default 1,
  parent_message_id uuid references public.outreach_messages(id) on delete set null,
  is_selected boolean not null default false,
  status public.outreach_status not null default 'draft',
  sent_at timestamptz,
  generation_meta jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_outreach_messages_updated_at
  before update on public.outreach_messages
  for each row execute function public.set_updated_at();

-- 7. conversations
create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  company_id uuid not null references public.companies(id) on delete cascade,
  contact_id uuid references public.contacts(id) on delete set null,
  channel public.outreach_channel not null,
  status public.conversation_status not null default 'active',
  summary text,
  summary_updated_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_conversations_updated_at
  before update on public.conversations
  for each row execute function public.set_updated_at();

-- 8. conversation_messages
create table public.conversation_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  company_id uuid not null references public.companies(id) on delete cascade,
  direction public.message_direction not null,
  body text not null,
  occurred_at timestamptz not null default now(),
  source public.message_source not null default 'manual',
  outreach_message_id uuid references public.outreach_messages(id) on delete set null,
  analysis jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_conversation_messages_updated_at
  before update on public.conversation_messages
  for each row execute function public.set_updated_at();

-- 9. followups
create table public.followups (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  company_id uuid not null references public.companies(id) on delete cascade,
  conversation_id uuid references public.conversations(id) on delete set null,
  due_at timestamptz not null,
  sequence_number integer not null default 1,
  type public.followup_type not null default 'first',
  status public.followup_status not null default 'scheduled',
  completed_at timestamptz,
  message_id uuid references public.outreach_messages(id) on delete set null,
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_followups_updated_at
  before update on public.followups
  for each row execute function public.set_updated_at();

-- 10. activities
create table public.activities (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  company_id uuid not null references public.companies(id) on delete cascade,
  type public.activity_type not null,
  description text not null,
  metadata jsonb not null default '{}'::jsonb,
  occurred_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_activities_updated_at
  before update on public.activities
  for each row execute function public.set_updated_at();

-- 11. tags & lead_tags
create table public.tags (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  color text not null default '#C6F432',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, name)
);

create trigger trg_tags_updated_at
  before update on public.tags
  for each row execute function public.set_updated_at();

create table public.lead_tags (
  company_id uuid not null references public.companies(id) on delete cascade,
  tag_id uuid not null references public.tags(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (company_id, tag_id)
);

-- 12. saved_filter_views
create table public.saved_filter_views (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  filters jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_saved_filter_views_updated_at
  before update on public.saved_filter_views
  for each row execute function public.set_updated_at();

-- 13. import_history
create table public.import_history (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  filename text not null,
  total_rows integer not null default 0,
  created_count integer not null default 0,
  skipped_count integer not null default 0,
  failed_count integer not null default 0,
  errors jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

-- 14. ai_usage_log
create table public.ai_usage_log (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  function_name text not null,
  model text not null,
  tokens_in integer not null default 0,
  tokens_out integer not null default 0,
  latency_ms integer not null default 0,
  error text,
  created_at timestamptz not null default now()
);

-- ============================================================================
-- INDEXES
-- ============================================================================

create index idx_companies_user_status on public.companies(user_id, status) where archived_at is null;
create index idx_companies_user_next_followup on public.companies(user_id, next_followup_at) where archived_at is null;
create unique index idx_companies_user_domain_unique on public.companies(user_id, domain)
  where archived_at is null and domain is not null and domain <> '';

create index idx_companies_name_trgm on public.companies using gin (name gin_trgm_ops);
create index idx_contacts_email_trgm on public.contacts using gin (email gin_trgm_ops);
create index idx_contacts_full_name_trgm on public.contacts using gin (full_name gin_trgm_ops);

create index idx_contacts_company on public.contacts(company_id);
create index idx_ai_analyses_company on public.ai_analyses(company_id, version desc);
create index idx_outreach_messages_company on public.outreach_messages(company_id, created_at desc);
create index idx_conversations_company on public.conversations(company_id, updated_at desc);
create index idx_conversation_messages_conv on public.conversation_messages(conversation_id, occurred_at asc);
create index idx_followups_user_due on public.followups(user_id, status, due_at);
create index idx_activities_company_occurred on public.activities(company_id, occurred_at desc);
create index idx_ai_usage_log_user_created on public.ai_usage_log(user_id, created_at desc);

-- ============================================================================
-- AUTO-PROVISION PROFILE & BUSINESS PROFILE ON SIGNUP
-- ============================================================================

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (user_id, full_name, avatar_url)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name', ''),
    coalesce(new.raw_user_meta_data->>'avatar_url', null)
  )
  on conflict (user_id) do nothing;

  insert into public.business_profiles (user_id, sender_name)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name', '')
  )
  on conflict (user_id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ============================================================================
-- DENORMALIZED COUNTER TRIGGERS
-- ============================================================================

create or replace function public.sync_company_next_followup()
returns trigger
language plpgsql
as $$
declare
  target_company_id uuid;
  earliest_due timestamptz;
begin
  target_company_id := coalesce(new.company_id, old.company_id);

  select min(due_at) into earliest_due
  from public.followups
  where company_id = target_company_id
    and status = 'scheduled';

  update public.companies
  set next_followup_at = earliest_due
  where id = target_company_id;

  return coalesce(new, old);
end;
$$;

create trigger trg_followups_sync_company
  after insert or update or delete on public.followups
  for each row execute function public.sync_company_next_followup();

-- ============================================================================
-- ROW LEVEL SECURITY (RLS) ON EVERY TABLE
-- ============================================================================

alter table public.profiles enable row level security;
alter table public.business_profiles enable row level security;
alter table public.business_profile_versions enable row level security;
alter table public.companies enable row level security;
alter table public.contacts enable row level security;
alter table public.ai_analyses enable row level security;
alter table public.outreach_messages enable row level security;
alter table public.conversations enable row level security;
alter table public.conversation_messages enable row level security;
alter table public.followups enable row level security;
alter table public.activities enable row level security;
alter table public.tags enable row level security;
alter table public.lead_tags enable row level security;
alter table public.saved_filter_views enable row level security;
alter table public.import_history enable row level security;
alter table public.ai_usage_log enable row level security;

-- Helper macro pattern: strict user_id = auth.uid() policies
create policy "profiles_owner_all" on public.profiles
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy "business_profiles_owner_all" on public.business_profiles
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy "business_profile_versions_owner_all" on public.business_profile_versions
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy "companies_owner_all" on public.companies
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy "contacts_owner_all" on public.contacts
  for all using (
    user_id = auth.uid()
    and exists (select 1 from public.companies c where c.id = company_id and c.user_id = auth.uid())
  )
  with check (
    user_id = auth.uid()
    and exists (select 1 from public.companies c where c.id = company_id and c.user_id = auth.uid())
  );

create policy "ai_analyses_owner_all" on public.ai_analyses
  for all using (
    user_id = auth.uid()
    and exists (select 1 from public.companies c where c.id = company_id and c.user_id = auth.uid())
  )
  with check (
    user_id = auth.uid()
    and exists (select 1 from public.companies c where c.id = company_id and c.user_id = auth.uid())
  );

create policy "outreach_messages_owner_all" on public.outreach_messages
  for all using (
    user_id = auth.uid()
    and exists (select 1 from public.companies c where c.id = company_id and c.user_id = auth.uid())
  )
  with check (
    user_id = auth.uid()
    and exists (select 1 from public.companies c where c.id = company_id and c.user_id = auth.uid())
  );

create policy "conversations_owner_all" on public.conversations
  for all using (
    user_id = auth.uid()
    and exists (select 1 from public.companies c where c.id = company_id and c.user_id = auth.uid())
  )
  with check (
    user_id = auth.uid()
    and exists (select 1 from public.companies c where c.id = company_id and c.user_id = auth.uid())
  );

create policy "conversation_messages_owner_all" on public.conversation_messages
  for all using (
    user_id = auth.uid()
    and exists (select 1 from public.conversations cv where cv.id = conversation_id and cv.user_id = auth.uid())
  )
  with check (
    user_id = auth.uid()
    and exists (select 1 from public.conversations cv where cv.id = conversation_id and cv.user_id = auth.uid())
  );

create policy "followups_owner_all" on public.followups
  for all using (
    user_id = auth.uid()
    and exists (select 1 from public.companies c where c.id = company_id and c.user_id = auth.uid())
  )
  with check (
    user_id = auth.uid()
    and exists (select 1 from public.companies c where c.id = company_id and c.user_id = auth.uid())
  );

create policy "activities_owner_all" on public.activities
  for all using (
    user_id = auth.uid()
    and exists (select 1 from public.companies c where c.id = company_id and c.user_id = auth.uid())
  )
  with check (
    user_id = auth.uid()
    and exists (select 1 from public.companies c where c.id = company_id and c.user_id = auth.uid())
  );

create policy "tags_owner_all" on public.tags
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy "lead_tags_owner_all" on public.lead_tags
  for all using (
    user_id = auth.uid()
    and exists (select 1 from public.companies c where c.id = company_id and c.user_id = auth.uid())
    and exists (select 1 from public.tags t where t.id = tag_id and t.user_id = auth.uid())
  )
  with check (
    user_id = auth.uid()
    and exists (select 1 from public.companies c where c.id = company_id and c.user_id = auth.uid())
    and exists (select 1 from public.tags t where t.id = tag_id and t.user_id = auth.uid())
  );

create policy "saved_filter_views_owner_all" on public.saved_filter_views
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy "import_history_owner_all" on public.import_history
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy "ai_usage_log_owner_select" on public.ai_usage_log
  for select using (user_id = auth.uid());

-- ============================================================================
-- HELPER RPC: DELETE ALL USER DATA (for Settings -> Delete Account / Wipe)
-- ============================================================================

create or replace function public.delete_my_account_data()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'Not authenticated';
  end if;

  delete from public.companies where user_id = uid;
  delete from public.tags where user_id = uid;
  delete from public.saved_filter_views where user_id = uid;
  delete from public.import_history where user_id = uid;
  delete from public.business_profile_versions where user_id = uid;
  delete from public.business_profiles where user_id = uid;
  delete from public.ai_usage_log where user_id = uid;
  delete from public.profiles where user_id = uid;
end;
$$;
