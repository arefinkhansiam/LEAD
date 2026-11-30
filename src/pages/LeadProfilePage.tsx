import { useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ExternalLink,
  Sparkles,
  Send,
  CalendarPlus,
  Archive,
  Copy,
  Mail,
  Phone,
  Plus,
  Trash2,
  Download,
  ArrowLeft,
} from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import { invokeEdgeFunction, supabase } from '@/lib/supabase';
import { CHANNELS, CLOSED_STATUSES, LEAD_STATUSES, STATUS_MAP } from '@/lib/constants';
import { formatDateOnly, formatDateTime } from '@/lib/utils';
import type {
  Activity,
  AiAnalysis,
  Company,
  Contact,
  Conversation,
  ConversationMessage,
  Followup,
  LeadStatus,
  OutreachChannel,
  OutreachMessage,
} from '@/types/database';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Input, Label, Select, Textarea } from '@/components/ui/Input';
import { ProvenanceBadge, ScoreRing, StatusBadge } from '@/components/ui/Badge';
import { PageSkeleton } from '@/components/ui/Skeleton';
import { Modal } from '@/components/ui/Modal';
import { ScoreBreakdownModal } from '@/components/leads/ScoreBreakdownModal';
import { LeadAiAnalysisTab } from '@/components/leads/LeadAiAnalysisTab';
import { LeadOutreachTab } from '@/components/leads/LeadOutreachTab';
import { LeadConversationsTab } from '@/components/leads/LeadConversationsTab';

type TabKey =
  | 'overview'
  | 'company'
  | 'contacts'
  | 'analysis'
  | 'outreach'
  | 'conversations'
  | 'followups'
  | 'activities';

const TABS: Array<{ key: TabKey; label: string }> = [
  { key: 'overview', label: 'Overview' },
  { key: 'company', label: 'Company Info' },
  { key: 'contacts', label: 'Contacts' },
  { key: 'analysis', label: 'AI Analysis' },
  { key: 'outreach', label: 'Outreach Messages' },
  { key: 'conversations', label: 'Conversations' },
  { key: 'followups', label: 'Follow-up History' },
  { key: 'activities', label: 'Notes & Activities' },
];

export function LeadProfilePage() {
  const { id } = useParams<{ id: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { user, profile } = useAuth();

  const initialTab = (searchParams.get('tab') as TabKey) || 'overview';
  const [activeTab, setActiveTab] = useState<TabKey>(initialTab);
  const [scoreModalOpen, setScoreModalOpen] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);

  const [lostModalOpen, setLostModalOpen] = useState(false);
  const [pendingClosedStatus, setPendingClosedStatus] = useState<LeadStatus | null>(null);
  const [lostReason, setLostReason] = useState('');

  const [addFollowupOpen, setAddFollowupOpen] = useState(false);
  const [newFollowupDate, setNewFollowupDate] = useState(() =>
    new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10)
  );
  const [newFollowupNote, setNewFollowupNote] = useState('');

  const [newContactOpen, setNewContactOpen] = useState(false);
  const [newContact, setNewContact] = useState({
    full_name: '',
    job_title: '',
    email: '',
    phone: '',
    linkedin_url: '',
    telegram: '',
    whatsapp: '',
  });

  const [activityFilter, setActivityFilter] = useState('all');
  const [noteInput, setNoteInput] = useState('');

  const { data, isLoading, refetch } = useQuery({
    queryKey: ['lead_detail', id],
    enabled: Boolean(id && user),
    queryFn: async () => {
      const [
        { data: company, error: compErr },
        { data: contacts },
        { data: analyses },
        { data: messages },
        { data: conversations },
        { data: convMessages },
        { data: followups },
        { data: activities },
      ] = await Promise.all([
        supabase.from('companies').select('*').eq('id', id!).single(),
        supabase.from('contacts').select('*').eq('company_id', id!).order('is_primary', { ascending: false }),
        supabase.from('ai_analyses').select('*').eq('company_id', id!).order('version', { ascending: false }),
        supabase.from('outreach_messages').select('*').eq('company_id', id!).order('created_at', { ascending: false }),
        supabase.from('conversations').select('*').eq('company_id', id!).order('updated_at', { ascending: false }),
        supabase.from('conversation_messages').select('*').eq('company_id', id!).order('occurred_at', { ascending: true }),
        supabase.from('followups').select('*').eq('company_id', id!).order('due_at', { ascending: true }),
        supabase.from('activities').select('*').eq('company_id', id!).order('occurred_at', { ascending: false }),
      ]);
      if (compErr || !company) throw compErr ?? new Error('Lead not found');
      return {
        company: company as Company,
        contacts: (contacts as Contact[]) ?? [],
        analyses: (analyses as AiAnalysis[]) ?? [],
        messages: (messages as OutreachMessage[]) ?? [],
        conversations: (conversations as Conversation[]) ?? [],
        convMessages: (convMessages as ConversationMessage[]) ?? [],
        followups: (followups as Followup[]) ?? [],
        activities: (activities as Activity[]) ?? [],
      };
    },
  });

  const setTab = (tab: TabKey) => {
    setActiveTab(tab);
    setSearchParams({ tab });
  };

  if (isLoading || !data) {
    return <PageSkeleton />;
  }

  const { company, contacts, analyses, messages, conversations, convMessages, followups, activities } = data;
  const latestAnalysis = analyses[0] ?? null;
  const pendingFollowups = followups.filter((f) => f.status === 'scheduled');
  const isOverdue =
    company.next_followup_at &&
    !CLOSED_STATUSES.includes(company.status) &&
    new Date(company.next_followup_at) < new Date();

  // Deterministic Next Best Action
  const nextBestAction = (() => {
    if (CLOSED_STATUSES.includes(company.status)) {
      return `Lead is closed (${STATUS_MAP[company.status].label}).`;
    }
    if (company.status === 'reply_received' || company.status === 'interested') {
      return 'Review client reply and send your next response in Conversations.';
    }
    if (isOverdue) {
      return 'Follow-up is overdue — open Follow-ups or generate a follow-up draft.';
    }
    if (analyses.length === 0) {
      return 'Run AI Analysis to score this lead and identify the best outreach angle.';
    }
    if (company.messages_sent_count === 0) {
      return 'Generate personalized outreach and send your first message.';
    }
    return 'Monitor for reply or prepare your next scheduled follow-up.';
  })();

  const handleStatusChange = async (nextStatus: LeadStatus) => {
    if (nextStatus === 'lost' || nextStatus === 'not_interested') {
      setPendingClosedStatus(nextStatus);
      setLostReason('');
      setLostModalOpen(true);
      return;
    }
    await applyStatusUpdate(nextStatus, null);
  };

  const applyStatusUpdate = async (nextStatus: LeadStatus, reason: string | null) => {
    if (!user) return;
    await supabase
      .from('companies')
      .update({ status: nextStatus, ...(reason ? { lost_reason: reason } : {}) })
      .eq('id', company.id);

    await supabase.from('activities').insert({
      user_id: user.id,
      company_id: company.id,
      type: 'status_changed',
      description: `Status changed from ${STATUS_MAP[company.status].label} to ${STATUS_MAP[nextStatus].label}${reason ? ` (${reason})` : ''}`,
      metadata: { from: company.status, to: nextStatus, reason },
    });
    toast.success(`Status updated to ${STATUS_MAP[nextStatus].label}`);
    refetch();
  };

  const handleQuickAnalyze = async () => {
    setAnalyzing(true);
    try {
      await invokeEdgeFunction('ai-analyze-company', { company_id: company.id });
      toast.success('AI Analysis completed');
      refetch();
      setTab('analysis');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Analysis failed');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleFieldAutosave = async (field: keyof Company, value: string) => {
    if (!user) return;
    const prev = company[field];
    if ((prev ?? '') === value) return;
    await supabase
      .from('companies')
      .update({ [field]: value.trim() || null })
      .eq('id', company.id);
    await supabase.from('activities').insert({
      user_id: user.id,
      company_id: company.id,
      type: 'lead_updated',
      description: `Updated ${field.replace(/_/g, ' ')}`,
    });
    toast.success('Saved');
    refetch();
  };

  const handleArchive = async () => {
    await supabase
      .from('companies')
      .update({ archived_at: new Date().toISOString() })
      .eq('id', company.id);
    toast.success(`Archived "${company.name}"`, {
      action: {
        label: 'Undo',
        onClick: async () => {
          await supabase.from('companies').update({ archived_at: null }).eq('id', company.id);
          refetch();
        },
      },
    });
    navigate('/leads');
  };

  const handleAddFollowup = async () => {
    if (!user || !newFollowupDate) return;
    const seq = followups.length + 1;
    await supabase.from('followups').insert({
      user_id: user.id,
      company_id: company.id,
      due_at: new Date(`${newFollowupDate}T09:00:00`).toISOString(),
      sequence_number: seq,
      type: seq === 1 ? 'first' : seq === 2 ? 'second' : seq === 3 ? 'final' : 'custom',
      status: 'scheduled',
      note: newFollowupNote.trim() || null,
    });
    await supabase.from('activities').insert({
      user_id: user.id,
      company_id: company.id,
      type: 'followup_scheduled',
      description: `Follow-up scheduled for ${newFollowupDate}`,
    });
    setAddFollowupOpen(false);
    setNewFollowupNote('');
    toast.success('Follow-up scheduled');
    refetch();
  };

  const handleAddContact = async () => {
    if (!user || !newContact.full_name.trim()) {
      toast.error('Contact name is required');
      return;
    }
    await supabase.from('contacts').insert({
      user_id: user.id,
      company_id: company.id,
      full_name: newContact.full_name.trim(),
      job_title: newContact.job_title.trim() || null,
      email: newContact.email.trim().toLowerCase() || null,
      phone: newContact.phone.trim() || null,
      linkedin_url: newContact.linkedin_url.trim() || null,
      telegram: newContact.telegram.trim() || null,
      whatsapp: newContact.whatsapp.trim() || null,
      is_primary: contacts.length === 0,
    });
    await supabase.from('activities').insert({
      user_id: user.id,
      company_id: company.id,
      type: 'contact_added',
      description: `Added contact ${newContact.full_name.trim()}`,
    });
    setNewContactOpen(false);
    setNewContact({
      full_name: '',
      job_title: '',
      email: '',
      phone: '',
      linkedin_url: '',
      telegram: '',
      whatsapp: '',
    });
    toast.success('Contact added');
    refetch();
  };

  const handleAddNote = async () => {
    if (!user || !noteInput.trim()) return;
    await supabase.from('activities').insert({
      user_id: user.id,
      company_id: company.id,
      type: 'note_added',
      description: noteInput.trim(),
    });
    setNoteInput('');
    toast.success('Note added to timeline');
    refetch();
  };

  const exportTimeline = () => {
    const text = activities
      .map((a) => `[${a.occurred_at}] (${a.type}) ${a.description}`)
      .join('\n');
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${company.name.toLowerCase().replace(/\s+/g, '-')}-timeline.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const filteredActivities =
    activityFilter === 'all' ? activities : activities.filter((a) => a.type === activityFilter);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4">
        <div className="flex items-center gap-2 text-xs text-[var(--muted)]">
          <button
            type="button"
            onClick={() => navigate('/leads')}
            className="inline-flex items-center gap-1 hover:text-[var(--text)] cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> All Leads
          </button>
        </div>

        <div className="flex flex-wrap items-start justify-between gap-4 rounded-[16px] border border-[var(--border)] bg-[var(--surface)] p-5">
          <div className="flex items-start gap-4">
            <ScoreRing
              score={company.lead_score}
              size={52}
              onClick={() => setScoreModalOpen(true)}
            />
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="text-xl sm:text-2xl font-bold tracking-tight">{company.name}</h1>
                <StatusBadge status={company.status} />
                {isOverdue && (
                  <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-red-500/15 text-red-400 border border-red-500/30">
                    Follow-up Overdue
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--muted)]">
                {company.website && (
                  <a
                    href={company.website.startsWith('http') ? company.website : `https://${company.website}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-[var(--accent)] hover:underline font-mono"
                  >
                    {company.domain || company.website} <ExternalLink className="h-3 w-3" />
                  </a>
                )}
                {company.industry && <span>• {company.industry}</span>}
                {company.country && <span>• {company.country}</span>}
                {company.primary_channel && (
                  <span className="capitalize">• Channel: {company.primary_channel}</span>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Select
              aria-label="Lead status"
              value={company.status}
              onChange={(e) => handleStatusChange(e.target.value as LeadStatus)}
              className="h-9 text-xs w-44"
            >
              {LEAD_STATUSES.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </Select>
            <Button size="sm" variant="secondary" onClick={handleQuickAnalyze} loading={analyzing}>
              <Sparkles className="h-3.5 w-3.5" /> Analyze
            </Button>
            <Button size="sm" onClick={() => setTab('outreach')}>
              <Send className="h-3.5 w-3.5" /> Outreach
            </Button>
            {!CLOSED_STATUSES.includes(company.status) && (
              <Button size="sm" variant="secondary" onClick={() => setAddFollowupOpen(true)}>
                <CalendarPlus className="h-3.5 w-3.5" /> Follow-up
              </Button>
            )}
            <Button size="sm" variant="ghost" aria-label="Archive lead" onClick={handleArchive}>
              <Archive className="h-4 w-4 text-[var(--muted)]" />
            </Button>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 overflow-x-auto border-b border-[var(--border)] pb-px">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setTab(t.key)}
            className={`px-4 py-2.5 text-xs font-medium whitespace-nowrap border-b-2 transition-colors cursor-pointer ${
              activeTab === t.key
                ? 'border-[var(--accent)] text-[var(--accent)]'
                : 'border-transparent text-[var(--muted)] hover:text-[var(--text)]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Tab Content */}
      {activeTab === 'overview' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-6">
            <Card className="border-[var(--accent)]/30 bg-[var(--accent)]/5">
              <CardHeader>
                <CardTitle className="text-sm text-[var(--accent)]">Next Best Action</CardTitle>
              </CardHeader>
              <CardContent className="text-sm">{nextBestAction}</CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-sm">Key Facts</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                <p className="text-[var(--muted)]">
                  {company.description || 'No description saved yet.'}
                </p>
                {company.marketing_strategy && (
                  <div>
                    <span className="text-xs font-semibold text-[var(--muted)]">Marketing Strategy</span>
                    <p className="text-xs mt-0.5">{company.marketing_strategy}</p>
                  </div>
                )}
                {company.notes && (
                  <div>
                    <span className="text-xs font-semibold text-[var(--muted)]">Notes</span>
                    <p className="text-xs mt-0.5 whitespace-pre-wrap">{company.notes}</p>
                  </div>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-sm">Recent Activity</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2.5">
                {activities.slice(0, 6).map((a) => (
                  <div
                    key={a.id}
                    className="flex items-start justify-between gap-3 text-xs border-b border-[var(--border)] last:border-0 pb-2"
                  >
                    <span>{a.description}</span>
                    <span className="font-mono text-[var(--muted)] shrink-0">
                      {formatDateTime(a.occurred_at, profile?.timezone)}
                    </span>
                  </div>
                ))}
              </CardContent>
            </Card>
          </div>

          <div className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle className="text-sm">Outreach Metrics</CardTitle>
              </CardHeader>
              <CardContent className="grid grid-cols-3 gap-2 text-center">
                <div className="rounded-lg bg-[var(--bg)] p-2.5 border border-[var(--border)]">
                  <p className="font-mono text-lg font-bold">{company.messages_sent_count}</p>
                  <p className="text-[11px] text-[var(--muted)]">Sent</p>
                </div>
                <div className="rounded-lg bg-[var(--bg)] p-2.5 border border-[var(--border)]">
                  <p className="font-mono text-lg font-bold text-[var(--accent)]">
                    {company.replies_received_count}
                  </p>
                  <p className="text-[11px] text-[var(--muted)]">Replies</p>
                </div>
                <div className="rounded-lg bg-[var(--bg)] p-2.5 border border-[var(--border)]">
                  <p className="font-mono text-lg font-bold">{company.followups_sent_count}</p>
                  <p className="text-[11px] text-[var(--muted)]">Follow-ups</p>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-sm">Schedule</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="text-[var(--muted)]">Last Contacted</span>
                  <span className="font-mono">
                    {formatDateOnly(company.last_contacted_at, profile?.timezone)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[var(--muted)]">Next Follow-up</span>
                  <span className={`font-mono ${isOverdue ? 'text-[var(--danger)] font-semibold' : ''}`}>
                    {formatDateOnly(company.next_followup_at, profile?.timezone)}
                  </span>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      )}

      {activeTab === 'company' && (
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">Company Information (Autosaves on blur)</CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {(
              [
                ['name', 'Company Name'],
                ['website', 'Website'],
                ['industry', 'Industry'],
                ['country', 'Country'],
                ['company_size', 'Company Size'],
                ['linkedin_url', 'LinkedIn URL'],
                ['instagram_url', 'Instagram URL'],
                ['youtube_url', 'YouTube URL'],
                ['lead_source', 'Lead Source'],
              ] as const
            ).map(([field, label]) => (
              <div key={field}>
                <div className="flex items-center justify-between mb-1">
                  <Label className="mb-0">{label}</Label>
                  {company.field_provenance?.[field] && (
                    <ProvenanceBadge state={company.field_provenance[field]} />
                  )}
                </div>
                <Input
                  defaultValue={(company[field] as string) ?? ''}
                  onBlur={(e) => handleFieldAutosave(field, e.target.value)}
                />
              </div>
            ))}
            <div>
              <Label>Primary Channel</Label>
              <Select
                value={company.primary_channel ?? ''}
                onChange={(e) =>
                  handleFieldAutosave('primary_channel', e.target.value as OutreachChannel)
                }
              >
                <option value="">Not set</option>
                {CHANNELS.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </Select>
            </div>
            <div className="sm:col-span-2">
              <Label>Description</Label>
              <Textarea
                defaultValue={company.description ?? ''}
                onBlur={(e) => handleFieldAutosave('description', e.target.value)}
              />
            </div>
            <div className="sm:col-span-2">
              <Label>Marketing Strategy</Label>
              <Textarea
                defaultValue={company.marketing_strategy ?? ''}
                onBlur={(e) => handleFieldAutosave('marketing_strategy', e.target.value)}
              />
            </div>
            <div className="sm:col-span-2">
              <Label>Notes</Label>
              <Textarea
                defaultValue={company.notes ?? ''}
                onBlur={(e) => handleFieldAutosave('notes', e.target.value)}
              />
            </div>
          </CardContent>
        </Card>
      )}

      {activeTab === 'contacts' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <Button size="sm" onClick={() => setNewContactOpen(true)}>
              <Plus className="h-4 w-4" /> Add Contact
            </Button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {contacts.map((c) => (
              <Card key={c.id} className="p-4 space-y-2.5">
                <div className="flex items-start justify-between">
                  <div>
                    <p className="font-semibold text-sm">
                      {c.full_name}{' '}
                      {c.is_primary && (
                        <span className="text-[10px] ml-1 px-2 py-0.5 rounded-full bg-[var(--accent)]/15 text-[var(--accent)]">
                          Primary
                        </span>
                      )}
                    </p>
                    <p className="text-xs text-[var(--muted)]">{c.job_title || 'No title'}</p>
                  </div>
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label="Delete contact"
                    onClick={async () => {
                      await supabase.from('contacts').delete().eq('id', c.id);
                      refetch();
                    }}
                  >
                    <Trash2 className="h-4 w-4 text-[var(--danger)]" />
                  </Button>
                </div>
                <div className="space-y-1.5 text-xs">
                  {c.email && (
                    <div className="flex items-center justify-between">
                      <a href={`mailto:${c.email}`} className="flex items-center gap-1.5 text-[var(--accent)] hover:underline">
                        <Mail className="h-3.5 w-3.5" /> {c.email}
                      </a>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard.writeText(c.email!);
                          toast.success('Email copied');
                        }}
                        className="text-[var(--muted)] hover:text-[var(--text)] cursor-pointer"
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                  {c.phone && (
                    <div className="flex items-center justify-between">
                      <a href={`tel:${c.phone}`} className="flex items-center gap-1.5 hover:underline">
                        <Phone className="h-3.5 w-3.5" /> {c.phone}
                      </a>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard.writeText(c.phone!);
                          toast.success('Phone copied');
                        }}
                        className="text-[var(--muted)] hover:text-[var(--text)] cursor-pointer"
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                  {c.telegram && (
                    <a
                      href={`https://t.me/${c.telegram.replace('@', '')}`}
                      target="_blank"
                      rel="noreferrer"
                      className="block text-sky-400 hover:underline"
                    >
                      Telegram: {c.telegram}
                    </a>
                  )}
                  {c.whatsapp && (
                    <a
                      href={`https://wa.me/${c.whatsapp.replace(/[^\d]/g, '')}`}
                      target="_blank"
                      rel="noreferrer"
                      className="block text-emerald-400 hover:underline"
                    >
                      WhatsApp: {c.whatsapp}
                    </a>
                  )}
                  {c.linkedin_url && (
                    <a
                      href={c.linkedin_url.startsWith('http') ? c.linkedin_url : `https://${c.linkedin_url}`}
                      target="_blank"
                      rel="noreferrer"
                      className="block text-[var(--muted)] hover:text-[var(--text)] truncate"
                    >
                      LinkedIn: {c.linkedin_url}
                    </a>
                  )}
                </div>
              </Card>
            ))}
          </div>
        </div>
      )}

      {activeTab === 'analysis' && (
        <LeadAiAnalysisTab
          companyId={company.id}
          analyses={analyses}
          onAnalysisCreated={refetch}
          onUseInOutreach={() => setTab('outreach')}
        />
      )}

      {activeTab === 'outreach' && (
        <LeadOutreachTab
          company={company}
          contacts={contacts}
          analyses={analyses}
          messages={messages}
          onRefresh={refetch}
        />
      )}

      {activeTab === 'conversations' && (
        <LeadConversationsTab
          company={company}
          conversations={conversations}
          convMessages={convMessages}
          replyDrafts={messages}
          pendingFollowups={pendingFollowups}
          onRefresh={refetch}
        />
      )}

      {activeTab === 'followups' && (
        <div className="space-y-4">
          {!CLOSED_STATUSES.includes(company.status) && (
            <div className="flex justify-end">
              <Button size="sm" onClick={() => setAddFollowupOpen(true)}>
                <CalendarPlus className="h-4 w-4" /> Schedule Follow-up
              </Button>
            </div>
          )}
          <Card>
            <CardContent className="divide-y divide-[var(--border)] p-0">
              {followups.length === 0 ? (
                <p className="p-6 text-center text-xs text-[var(--muted)]">No follow-ups scheduled yet.</p>
              ) : (
                followups.map((f) => (
                  <div key={f.id} className="p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div>
                      <p className="font-medium">
                        Follow-up #{f.sequence_number} ({f.type})
                      </p>
                      <p className="text-[var(--muted)] font-mono">
                        Due: {formatDateOnly(f.due_at, profile?.timezone)}
                        {f.note ? ` • ${f.note}` : ''}
                      </p>
                    </div>
                    <span className="capitalize px-2.5 py-0.5 rounded-full border border-[var(--border)] bg-[var(--bg)]">
                      {f.status}
                    </span>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {activeTab === 'activities' && (
        <div className="space-y-4">
          <Card className="p-4 space-y-3">
            <Textarea
              value={noteInput}
              onChange={(e) => setNoteInput(e.target.value)}
              placeholder="Add a note to the chronological timeline..."
              className="min-h-[70px]"
            />
            <div className="flex justify-end">
              <Button size="sm" onClick={handleAddNote}>
                Add Note
              </Button>
            </div>
          </Card>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <Select
              value={activityFilter}
              onChange={(e) => setActivityFilter(e.target.value)}
              className="w-48 h-9 text-xs"
            >
              <option value="all">All Activity Types</option>
              <option value="message_sent">Messages Sent</option>
              <option value="reply_received">Replies Received</option>
              <option value="status_changed">Status Changes</option>
              <option value="analysis_run">AI Analyses</option>
              <option value="note_added">Notes</option>
            </Select>
            <Button size="sm" variant="secondary" onClick={exportTimeline}>
              <Download className="h-3.5 w-3.5" /> Export Timeline
            </Button>
          </div>

          <Card>
            <CardContent className="divide-y divide-[var(--border)] p-0">
              {filteredActivities.map((a) => (
                <div key={a.id} className="p-4 flex items-start justify-between gap-4 text-xs">
                  <div>
                    <span className="font-mono text-[10px] uppercase text-[var(--accent)] mr-2">
                      {a.type.replace(/_/g, ' ')}
                    </span>
                    <span>{a.description}</span>
                  </div>
                  <span className="font-mono text-[var(--muted)] shrink-0">
                    {formatDateTime(a.occurred_at, profile?.timezone)}
                  </span>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      )}

      {/* Modals */}
      <ScoreBreakdownModal
        open={scoreModalOpen}
        onClose={() => setScoreModalOpen(false)}
        analysis={latestAnalysis}
        score={company.lead_score}
      />

      <Modal
        open={lostModalOpen}
        onClose={() => setLostModalOpen(false)}
        title={`Reason for ${pendingClosedStatus === 'not_interested' ? 'Not Interested' : 'Lost'}`}
        maxWidth="max-w-md"
      >
        <div className="space-y-4">
          <Input
            value={lostReason}
            onChange={(e) => setLostReason(e.target.value)}
            placeholder="e.g. Budget frozen, using in-house team, no response"
          />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setLostModalOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                if (pendingClosedStatus) {
                  applyStatusUpdate(pendingClosedStatus, lostReason.trim() || null);
                }
                setLostModalOpen(false);
              }}
            >
              Confirm Status
            </Button>
          </div>
        </div>
      </Modal>

      <Modal
        open={addFollowupOpen}
        onClose={() => setAddFollowupOpen(false)}
        title="Schedule Follow-up"
        maxWidth="max-w-sm"
      >
        <div className="space-y-4">
          <div>
            <Label>Due Date</Label>
            <Input
              type="date"
              value={newFollowupDate}
              onChange={(e) => setNewFollowupDate(e.target.value)}
            />
          </div>
          <div>
            <Label>Note (optional)</Label>
            <Input
              value={newFollowupNote}
              onChange={(e) => setNewFollowupNote(e.target.value)}
              placeholder="Angle or reminder"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setAddFollowupOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleAddFollowup}>Schedule</Button>
          </div>
        </div>
      </Modal>

      <Modal
        open={newContactOpen}
        onClose={() => setNewContactOpen(false)}
        title="Add Contact"
        maxWidth="max-w-md"
      >
        <div className="space-y-3">
          <Input
            placeholder="Full Name *"
            value={newContact.full_name}
            onChange={(e) => setNewContact({ ...newContact, full_name: e.target.value })}
          />
          <Input
            placeholder="Job Title"
            value={newContact.job_title}
            onChange={(e) => setNewContact({ ...newContact, job_title: e.target.value })}
          />
          <Input
            placeholder="Email"
            value={newContact.email}
            onChange={(e) => setNewContact({ ...newContact, email: e.target.value })}
          />
          <Input
            placeholder="Phone"
            value={newContact.phone}
            onChange={(e) => setNewContact({ ...newContact, phone: e.target.value })}
          />
          <Input
            placeholder="LinkedIn URL"
            value={newContact.linkedin_url}
            onChange={(e) => setNewContact({ ...newContact, linkedin_url: e.target.value })}
          />
          <Input
            placeholder="Telegram @handle"
            value={newContact.telegram}
            onChange={(e) => setNewContact({ ...newContact, telegram: e.target.value })}
          />
          <Input
            placeholder="WhatsApp number"
            value={newContact.whatsapp}
            onChange={(e) => setNewContact({ ...newContact, whatsapp: e.target.value })}
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setNewContactOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleAddContact}>Save Contact</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
