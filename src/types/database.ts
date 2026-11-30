export type LeadStatus =
  | 'new_lead'
  | 'researching'
  | 'ready_to_contact'
  | 'email_sent'
  | 'instagram_dm_sent'
  | 'linkedin_dm_sent'
  | 'telegram_message_sent'
  | 'contacted'
  | 'followup_required'
  | 'followup_sent'
  | 'no_response'
  | 'reply_received'
  | 'interested'
  | 'negotiation'
  | 'meeting_scheduled'
  | 'converted_won'
  | 'not_interested'
  | 'lost';

export type OutreachChannel = 'email' | 'instagram' | 'linkedin' | 'telegram' | 'whatsapp';

export type OutreachKind = 'first_outreach' | 'followup_1' | 'followup_2' | 'followup_final' | 'reply';

export type OutreachStatus = 'draft' | 'sent';

export type ConversationStatus = 'active' | 'paused' | 'closed';

export type MessageDirection = 'outbound' | 'inbound';

export type MessageSource = 'ai_draft_sent' | 'manual' | 'pasted_reply';

export type FollowupType = 'first' | 'second' | 'final' | 'custom';

export type FollowupStatus = 'scheduled' | 'completed' | 'skipped';

export type ActivityType =
  | 'lead_created'
  | 'lead_updated'
  | 'analysis_run'
  | 'message_generated'
  | 'message_sent'
  | 'reply_received'
  | 'status_changed'
  | 'followup_scheduled'
  | 'followup_completed'
  | 'note_added'
  | 'contact_added'
  | 'tag_added'
  | 'import';

export type ProvenanceState = 'verified' | 'assumed' | 'missing';

export interface ServiceItem {
  name: string;
  description: string;
  pricing_note?: string;
}

export interface CaseStudyItem {
  title: string;
  summary: string;
  result: string;
  link?: string;
}

export interface PortfolioLinkItem {
  label: string;
  url: string;
}

export interface Profile {
  id: string;
  user_id: string;
  full_name: string | null;
  avatar_url: string | null;
  timezone: string;
  theme: 'dark' | 'light';
  onboarding_completed: boolean;
  default_followup_intervals: number[];
  ai_preferences: {
    analysis_model: string;
    rewrite_model: string;
    creativity: 'focused' | 'balanced' | 'creative';
    message_length: 'short' | 'medium' | 'detailed';
  };
  created_at: string;
  updated_at: string;
}

export interface BusinessProfile {
  id: string;
  user_id: string;
  business_name: string;
  website: string | null;
  description: string | null;
  services: ServiceItem[];
  industries: string[];
  achievements: string | null;
  portfolio_links: PortfolioLinkItem[];
  case_studies: CaseStudyItem[];
  pricing_info: string | null;
  contact_info: Record<string, string>;
  communication_style: string | null;
  target_client_profile: string | null;
  sender_name: string | null;
  sender_title: string | null;
  default_language: string;
  signature: string | null;
  preset_type: string | null;
  created_at: string;
  updated_at: string;
}

export interface BusinessProfileVersion {
  id: string;
  business_profile_id: string;
  user_id: string;
  version_number: number;
  snapshot: BusinessProfile;
  created_at: string;
}

export interface Company {
  id: string;
  user_id: string;
  name: string;
  website: string | null;
  domain: string | null;
  industry: string | null;
  country: string | null;
  company_size: string | null;
  description: string | null;
  linkedin_url: string | null;
  instagram_url: string | null;
  facebook_url: string | null;
  x_url: string | null;
  youtube_url: string | null;
  services_offered: string | null;
  products_sold: string | null;
  marketing_strategy: string | null;
  existing_creator_campaigns: string | null;
  potential_requirements: string | null;
  collaboration_opportunities: string | null;
  notes: string | null;
  lead_source: string | null;
  status: LeadStatus;
  lost_reason: string | null;
  lead_score: number | null;
  last_contacted_at: string | null;
  next_followup_at: string | null;
  primary_channel: OutreachChannel | null;
  messages_sent_count: number;
  replies_received_count: number;
  followups_sent_count: number;
  raw_research_input: string | null;
  field_provenance: Record<string, ProvenanceState>;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface Contact {
  id: string;
  user_id: string;
  company_id: string;
  full_name: string;
  job_title: string | null;
  email: string | null;
  phone: string | null;
  linkedin_url: string | null;
  instagram_url: string | null;
  telegram: string | null;
  whatsapp: string | null;
  other_links: Record<string, string>;
  is_primary: boolean;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface ClaimItem {
  statement: string;
  source_field?: string;
  rationale?: string;
}

export interface ScoreBreakdown {
  business_relevance: number;      // max 25
  service_compatibility: number;   // max 25
  potential_demand: number;        // max 20
  contact_availability: number;    // max 15
  collaboration_potential: number; // max 15
  confidence: 'high' | 'medium' | 'low';
  capped_due_to_missing_data?: boolean;
  how_to_improve: string[];
}

export interface AiAnalysis {
  id: string;
  user_id: string;
  company_id: string;
  version: number;
  overview: {
    summary: string;
    industry: string;
    business_model: string;
    target_customers: string;
    verified: ClaimItem[];
    assumptions: ClaimItem[];
  };
  marketing: {
    promotion_channels: string;
    influencer: { status: 'yes' | 'no' | 'unknown'; evidence: string };
    affiliate: { status: 'yes' | 'no' | 'unknown'; evidence: string };
    creator_campaigns: { status: 'yes' | 'no' | 'unknown'; evidence: string };
    podcast: { status: 'yes' | 'no' | 'unknown'; evidence: string };
    short_form_video: { status: 'yes' | 'no' | 'unknown'; evidence: string };
    verified: ClaimItem[];
    assumptions: ClaimItem[];
  };
  opportunities: {
    matching_services: string[];
    problems_solved: string[];
    why_needed: string;
    strongest_collaboration: string;
    verified: ClaimItem[];
    assumptions: ClaimItem[];
  };
  decision_maker: {
    best_role: string;
    best_channel: OutreachChannel;
    matching_contact_id: string | null;
    matching_contact_name: string | null;
    rationale: string;
    verified: ClaimItem[];
    assumptions: ClaimItem[];
  };
  outreach_strategy: {
    angle: string;
    recommended_channel: OutreachChannel;
    selling_points: string[];
    objections: Array<{ objection: string; handling: string }>;
    recommended_cta: string;
    verified: ClaimItem[];
    assumptions: ClaimItem[];
  };
  score: number;
  score_breakdown: ScoreBreakdown;
  score_explanation: string | null;
  verified_facts: ClaimItem[];
  assumptions: ClaimItem[];
  missing_info: string[];
  model: string | null;
  tokens_used: number | null;
  created_at: string;
  updated_at: string;
}

export interface OutreachMessage {
  id: string;
  user_id: string;
  company_id: string;
  contact_id: string | null;
  channel: OutreachChannel;
  kind: OutreachKind;
  subject: string | null;
  body: string;
  version: number;
  parent_message_id: string | null;
  is_selected: boolean;
  status: OutreachStatus;
  sent_at: string | null;
  generation_meta: {
    personalization_notes?: string[];
    alt_subjects?: string[];
    connection_note?: string;
    objective?: string;
    rewrite_action?: string;
  };
  created_at: string;
  updated_at: string;
}

export interface Conversation {
  id: string;
  user_id: string;
  company_id: string;
  contact_id: string | null;
  channel: OutreachChannel;
  status: ConversationStatus;
  summary: string | null;
  summary_updated_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ReplyAnalysis {
  meaning: string;
  interest_level: 'none' | 'low' | 'medium' | 'high';
  intent:
    | 'pricing_request'
    | 'info_request'
    | 'scheduling'
    | 'objection'
    | 'not_interested'
    | 'referral'
    | 'out_of_office'
    | 'unclear';
  questions: string[];
  objections: string[];
  information_needed: string[];
  sentiment: 'positive' | 'neutral' | 'skeptical' | 'negative';
  risks: string[];
  best_next_step: string;
  suggested_status: LeadStatus;
}

export interface ConversationMessage {
  id: string;
  user_id: string;
  conversation_id: string;
  company_id: string;
  direction: MessageDirection;
  body: string;
  occurred_at: string;
  source: MessageSource;
  outreach_message_id: string | null;
  analysis: ReplyAnalysis | null;
  created_at: string;
  updated_at: string;
}

export interface Followup {
  id: string;
  user_id: string;
  company_id: string;
  conversation_id: string | null;
  due_at: string;
  sequence_number: number;
  type: FollowupType;
  status: FollowupStatus;
  completed_at: string | null;
  message_id: string | null;
  note: string | null;
  created_at: string;
  updated_at: string;
}

export interface Activity {
  id: string;
  user_id: string;
  company_id: string;
  type: ActivityType;
  description: string;
  metadata: Record<string, unknown>;
  occurred_at: string;
  created_at: string;
  updated_at: string;
}

export interface Tag {
  id: string;
  user_id: string;
  name: string;
  color: string;
  created_at: string;
  updated_at: string;
}

export interface SavedFilterView {
  id: string;
  user_id: string;
  name: string;
  filters: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

export interface ImportHistory {
  id: string;
  user_id: string;
  filename: string;
  total_rows: number;
  created_count: number;
  skipped_count: number;
  failed_count: number;
  errors: Array<{ row: number; reason: string }>;
  created_at: string;
}

export interface CompanyWithRelations extends Company {
  contacts?: Contact[];
  tags?: Tag[];
  latest_analysis?: AiAnalysis | null;
}
