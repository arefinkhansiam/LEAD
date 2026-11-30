import type { LeadStatus, OutreachChannel } from '@/types/database';

export const AI_MODELS = {
  ANALYSIS_AND_CHAT: 'gpt-4o',
  REWRITE: 'gpt-4o-mini',
} as const;

export const DEFAULT_FOLLOWUP_INTERVALS = [3, 7, 14];

export type StatusColorFamily = 'grey' | 'blue' | 'amber' | 'lime' | 'red';

export interface StatusMeta {
  value: LeadStatus;
  label: string;
  group: 'prospecting' | 'outreach' | 'followup' | 'engaged' | 'closed';
  colorFamily: StatusColorFamily;
}

export const LEAD_STATUSES: StatusMeta[] = [
  // Prospecting (grey)
  { value: 'new_lead', label: 'New Lead', group: 'prospecting', colorFamily: 'grey' },
  { value: 'researching', label: 'Researching', group: 'prospecting', colorFamily: 'grey' },
  { value: 'ready_to_contact', label: 'Ready to Contact', group: 'prospecting', colorFamily: 'grey' },
  // Outreach (blue)
  { value: 'email_sent', label: 'Email Sent', group: 'outreach', colorFamily: 'blue' },
  { value: 'instagram_dm_sent', label: 'Instagram DM Sent', group: 'outreach', colorFamily: 'blue' },
  { value: 'linkedin_dm_sent', label: 'LinkedIn DM Sent', group: 'outreach', colorFamily: 'blue' },
  { value: 'telegram_message_sent', label: 'Telegram Message Sent', group: 'outreach', colorFamily: 'blue' },
  { value: 'contacted', label: 'Contacted', group: 'outreach', colorFamily: 'blue' },
  // Follow-up (amber)
  { value: 'followup_required', label: 'Follow-up Required', group: 'followup', colorFamily: 'amber' },
  { value: 'followup_sent', label: 'Follow-up Sent', group: 'followup', colorFamily: 'amber' },
  { value: 'no_response', label: 'No Response', group: 'followup', colorFamily: 'amber' },
  // Engaged (lime / blue)
  { value: 'reply_received', label: 'Reply Received', group: 'engaged', colorFamily: 'lime' },
  { value: 'interested', label: 'Interested', group: 'engaged', colorFamily: 'lime' },
  { value: 'negotiation', label: 'Negotiation', group: 'engaged', colorFamily: 'lime' },
  { value: 'meeting_scheduled', label: 'Meeting Scheduled', group: 'engaged', colorFamily: 'lime' },
  // Closed (lime / red)
  { value: 'converted_won', label: 'Converted / Won', group: 'closed', colorFamily: 'lime' },
  { value: 'not_interested', label: 'Not Interested', group: 'closed', colorFamily: 'red' },
  { value: 'lost', label: 'Lost', group: 'closed', colorFamily: 'red' },
];

export const STATUS_MAP: Record<LeadStatus, StatusMeta> = Object.fromEntries(
  LEAD_STATUSES.map((s) => [s.value, s])
) as Record<LeadStatus, StatusMeta>;

export const KANBAN_STAGE_GROUPS = [
  {
    id: 'prospecting' as const,
    title: 'Prospecting',
    statuses: ['new_lead', 'researching', 'ready_to_contact'] as LeadStatus[],
  },
  {
    id: 'outreach' as const,
    title: 'Outreach',
    statuses: [
      'email_sent',
      'instagram_dm_sent',
      'linkedin_dm_sent',
      'telegram_message_sent',
      'contacted',
    ] as LeadStatus[],
  },
  {
    id: 'followup' as const,
    title: 'Follow-up',
    statuses: ['followup_required', 'followup_sent', 'no_response'] as LeadStatus[],
  },
  {
    id: 'engaged' as const,
    title: 'Engaged',
    statuses: ['reply_received', 'interested', 'negotiation', 'meeting_scheduled'] as LeadStatus[],
  },
  {
    id: 'closed' as const,
    title: 'Closed',
    statuses: ['converted_won', 'not_interested', 'lost'] as LeadStatus[],
  },
];

export const SENT_STATUSES: LeadStatus[] = [
  'email_sent',
  'instagram_dm_sent',
  'linkedin_dm_sent',
  'telegram_message_sent',
  'contacted',
];

export const CLOSED_STATUSES: LeadStatus[] = ['converted_won', 'not_interested', 'lost'];

export function channelToSentStatus(channel: OutreachChannel): LeadStatus {
  switch (channel) {
    case 'email':
      return 'email_sent';
    case 'instagram':
      return 'instagram_dm_sent';
    case 'linkedin':
      return 'linkedin_dm_sent';
    case 'telegram':
      return 'telegram_message_sent';
    case 'whatsapp':
      return 'contacted';
  }
}

export const CHANNELS: Array<{ value: OutreachChannel; label: string; maxWordsHint: string }> = [
  { value: 'email', label: 'Email', maxWordsHint: '70–130 words + subject' },
  { value: 'instagram', label: 'Instagram DM', maxWordsHint: '≤60 words, casual' },
  { value: 'linkedin', label: 'LinkedIn', maxWordsHint: '≤90 words (note ≤280 chars)' },
  { value: 'telegram', label: 'Telegram', maxWordsHint: '≤60 words, direct' },
  { value: 'whatsapp', label: 'WhatsApp', maxWordsHint: '≤60 words, polite' },
];

export interface AgencyPreset {
  id: string;
  label: string;
  description: string;
  hintServices: Array<{ name: string; description: string; pricing_note?: string }>;
  hintCommunicationStyle: string;
  hintTargetClient: string;
  hintIndustries: string[];
}

export const AGENCY_PRESETS: AgencyPreset[] = [
  {
    id: 'clipping_agency',
    label: 'Creator / Clipping Agency',
    description: 'UGC, short-form clipping, affiliate & creator distribution campaigns.',
    hintServices: [
      {
        name: 'Short-Form Clipping Distribution',
        description: 'High-volume edited clips distributed across TikTok, Reels & Shorts.',
        pricing_note: 'Optional: retainer or per-view CPM',
      },
      {
        name: 'UGC & Creator Campaign Management',
        description: 'End-to-end creator sourcing, briefs, and performance tracking.',
      },
    ],
    hintCommunicationStyle: 'Direct, modern, metrics-focused, compliant for regulated verticals.',
    hintTargetClient: 'Podcasts, consumer apps, SaaS brands, gaming, and media companies.',
    hintIndustries: ['Media & Podcasts', 'SaaS', 'Consumer Apps', 'Gaming'],
  },
  {
    id: 'marketing_agency',
    label: 'Marketing Agency',
    description: 'Paid media, SEO, lifecycle email, or full-funnel growth.',
    hintServices: [
      {
        name: 'Performance Paid Acquisition',
        description: 'Meta, TikTok, and Google Ads creative testing and media buying.',
      },
      {
        name: 'Lifecycle Email & Retention',
        description: 'Automated flows and weekly campaigns that lift repeat revenue.',
      },
    ],
    hintCommunicationStyle: 'Consultative, clear ROI framing without exaggerated guarantees.',
    hintTargetClient: 'E-commerce brands and B2B companies with $1M–$20M annual revenue.',
    hintIndustries: ['E-commerce', 'B2B SaaS', 'Consumer Brands'],
  },
  {
    id: 'software_studio',
    label: 'Software / SaaS Studio',
    description: 'Custom web apps, AI integrations, MVPs, and product engineering.',
    hintServices: [
      {
        name: 'MVP & Product Engineering',
        description: 'Full-stack React/TypeScript & cloud architecture from spec to launch.',
      },
      {
        name: 'AI Workflow Automation',
        description: 'Custom LLM agents and internal tooling integrated with existing ops.',
      },
    ],
    hintCommunicationStyle: 'Technical, concise, grounded in architecture and delivery speed.',
    hintTargetClient: 'Funded startups and mid-market ops teams.',
    hintIndustries: ['SaaS', 'Fintech', 'Logistics', 'Healthcare Tech'],
  },
  {
    id: 'freelancer',
    label: 'Freelancer / Consultant',
    description: 'Independent specialist offering focused advisory or execution.',
    hintServices: [
      {
        name: '1-on-1 Advisory & Execution Sprint',
        description: 'Focused 2-week or monthly engagement solving one high-leverage bottleneck.',
      },
    ],
    hintCommunicationStyle: 'Warm, peer-to-peer, low-ego, specific.',
    hintTargetClient: 'Founders and heads of growth at 10–100 person companies.',
    hintIndustries: ['Technology', 'B2B Services'],
  },
];

export const SPAM_TRIGGER_PHRASES = [
  'guarantee',
  '100% free',
  'act now',
  'limited time',
  'urgent',
  'click here',
  'buy now',
  'risk free',
  'double your',
  'make money',
  'i hope this email finds you well',
  'quick question',
  'synergy',
  'circle back',
];
