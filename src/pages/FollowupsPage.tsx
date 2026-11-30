import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { addDays } from 'date-fns';
import {
  CalendarClock,
  Sparkles,
  Check,
  SkipForward,
  Clock,
  Calendar as CalendarIcon,
  List,
  Copy,
  CheckCircle2,
} from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import { invokeEdgeFunction, supabase } from '@/lib/supabase';
import { CLOSED_STATUSES } from '@/lib/constants';
import { formatDateOnly } from '@/lib/utils';
import type { Company, Followup, OutreachMessage } from '@/types/database';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Input } from '@/components/ui/Input';
import { EmptyState } from '@/components/ui/EmptyState';
import { Modal } from '@/components/ui/Modal';
import { PageSkeleton } from '@/components/ui/Skeleton';
import { MarkAsSentModal } from '@/components/leads/MarkAsSentModal';

interface FollowupWithCompany extends Followup {
  company: Company;
}

export function FollowupsPage() {
  const { user, profile } = useAuth();
  const navigate = useNavigate();
  const [tab, setTab] = useState<'due_today' | 'overdue' | 'upcoming' | 'completed' | 'history'>('due_today');
  const [viewMode, setViewMode] = useState<'list' | 'calendar'>('list');
  const [generatingId, setGeneratingId] = useState<string | null>(null);
  const [generatedDraft, setGeneratedDraft] = useState<{
    followup: FollowupWithCompany;
    message: OutreachMessage;
  } | null>(null);
  const [rescheduleTarget, setRescheduleTarget] = useState<FollowupWithCompany | null>(null);
  const [rescheduleDate, setRescheduleDate] = useState('');
  const [markSentTarget, setMarkSentTarget] = useState<{
    company: Company;
    message: OutreachMessage;
  } | null>(null);

  const { data: followups = [], isLoading, refetch } = useQuery({
    queryKey: ['followups_center', user?.id],
    enabled: Boolean(user),
    queryFn: async () => {
      const { data } = await supabase
        .from('followups')
        .select('*, company:companies(*)')
        .order('due_at', { ascending: true });
      return ((data as FollowupWithCompany[]) ?? []).filter(
        (f) => f.company && !f.company.archived_at && !CLOSED_STATUSES.includes(f.company.status)
      );
    },
  });

  if (isLoading) return <PageSkeleton />;

  const now = new Date();
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  const endOfToday = new Date();
  endOfToday.setHours(23, 59, 59, 999);

  const categorized = {
    overdue: followups.filter((f) => f.status === 'scheduled' && new Date(f.due_at) < startOfToday),
    due_today: followups.filter(
      (f) =>
        f.status === 'scheduled' &&
        new Date(f.due_at) >= startOfToday &&
        new Date(f.due_at) <= endOfToday
    ),
    upcoming: followups.filter((f) => f.status === 'scheduled' && new Date(f.due_at) > endOfToday),
    completed: followups.filter((f) => f.status === 'completed'),
    history: followups.filter((f) => f.status !== 'scheduled'),
  };

  const currentList = categorized[tab];

  const handleGenerateFollowup = async (f: FollowupWithCompany) => {
    setGeneratingId(f.id);
    try {
      const fType =
        f.type === 'custom'
          ? f.sequence_number === 1
            ? 'first'
            : f.sequence_number === 2
              ? 'second'
              : 'final'
          : f.type;

      const res = await invokeEdgeFunction<
        { company_id: string; followup_type: 'first' | 'second' | 'final' },
        { message?: OutreachMessage; route_to_reply_assistant?: boolean; reason?: string }
      >('ai-generate-followup', {
        company_id: f.company_id,
        followup_type: fType,
      });

      if (res.route_to_reply_assistant) {
        toast.info(res.reason || 'Lead already replied. Opening Conversations...');
        navigate(`/leads/${f.company_id}?tab=conversations`);
        return;
      }

      if (res.message) {
        setGeneratedDraft({ followup: f, message: res.message });
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to generate follow-up');
    } finally {
      setGeneratingId(null);
    }
  };

  const handleMarkDone = async (f: FollowupWithCompany) => {
    if (!user) return;
    await supabase
      .from('followups')
      .update({ status: 'completed', completed_at: new Date().toISOString() })
      .eq('id', f.id);
    await supabase.from('activities').insert({
      user_id: user.id,
      company_id: f.company_id,
      type: 'followup_completed',
      description: `Follow-up #${f.sequence_number} marked completed`,
    });
    toast.success('Follow-up completed');
    refetch();
  };

  const handleSkip = async (f: FollowupWithCompany) => {
    await supabase.from('followups').update({ status: 'skipped' }).eq('id', f.id);
    toast.success('Follow-up skipped');
    refetch();
  };

  const handleSnooze = async (f: FollowupWithCompany, days: number) => {
    const nextDue = addDays(now, days).toISOString();
    await supabase.from('followups').update({ due_at: nextDue }).eq('id', f.id);
    toast.success(`Snoozed ${days} day(s)`);
    refetch();
  };

  const handleReschedule = async () => {
    if (!rescheduleTarget || !rescheduleDate) return;
    await supabase
      .from('followups')
      .update({ due_at: new Date(`${rescheduleDate}T09:00:00`).toISOString() })
      .eq('id', rescheduleTarget.id);
    setRescheduleTarget(null);
    toast.success('Rescheduled');
    refetch();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <CalendarClock className="h-6 w-6 text-[var(--accent)]" />
            Follow-up Center
          </h1>
          <p className="text-sm text-[var(--muted)] mt-1">
            Timezone: <span className="font-mono">{profile?.timezone || 'Local'}</span>
          </p>
        </div>

        <div className="inline-flex rounded-[10px] border border-[var(--border)] bg-[var(--surface)] p-0.5">
          <button
            type="button"
            onClick={() => setViewMode('list')}
            className={`p-2 rounded-lg cursor-pointer ${
              viewMode === 'list' ? 'bg-[var(--elevated)] text-[var(--accent)]' : 'text-[var(--muted)]'
            }`}
            aria-label="List view"
          >
            <List className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setViewMode('calendar')}
            className={`p-2 rounded-lg cursor-pointer ${
              viewMode === 'calendar' ? 'bg-[var(--elevated)] text-[var(--accent)]' : 'text-[var(--muted)]'
            }`}
            aria-label="Calendar agenda view"
          >
            <CalendarIcon className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-[var(--border)] pb-3">
        {(
          [
            ['overdue', `Overdue (${categorized.overdue.length})`],
            ['due_today', `Due Today (${categorized.due_today.length})`],
            ['upcoming', `Upcoming (${categorized.upcoming.length})`],
            ['completed', `Completed (${categorized.completed.length})`],
            ['history', `History (${categorized.history.length})`],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`px-3.5 py-2 rounded-[10px] text-xs font-medium border cursor-pointer ${
              tab === key
                ? 'bg-[var(--accent)]/15 text-[var(--accent)] border-[var(--accent)]/40'
                : 'bg-[var(--surface)] text-[var(--muted)] border-[var(--border)]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {currentList.length === 0 ? (
        <EmptyState
          icon={CalendarClock}
          title="No follow-ups in this view"
          description="Follow-ups are scheduled automatically when you mark outreach as sent."
        />
      ) : viewMode === 'calendar' ? (
        <div className="space-y-4">
          {Object.entries(
            currentList.reduce<Record<string, FollowupWithCompany[]>>((acc, item) => {
              const day = formatDateOnly(item.due_at, profile?.timezone);
              acc[day] = acc[day] ? [...acc[day], item] : [item];
              return acc;
            }, {})
          ).map(([day, items]) => (
            <Card key={day} className="p-4 space-y-2.5">
              <h3 className="text-xs font-mono font-semibold text-[var(--accent)]">{day}</h3>
              <div className="space-y-2">
                {items.map((f) => (
                  <div
                    key={f.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[var(--bg)] border border-[var(--border)] px-3 py-2 text-xs"
                  >
                    <Link to={`/leads/${f.company_id}`} className="font-medium hover:text-[var(--accent)]">
                      {f.company.name} — Follow-up #{f.sequence_number}
                    </Link>
                    {f.status === 'scheduled' && (
                      <Button
                        size="sm"
                        onClick={() => handleGenerateFollowup(f)}
                        loading={generatingId === f.id}
                      >
                        <Sparkles className="h-3.5 w-3.5" /> Generate
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            </Card>
          ))}
        </div>
      ) : (
        <Card className="divide-y divide-[var(--border)]">
          {currentList.map((f) => {
            const daysSinceLast = f.company.last_contacted_at
              ? Math.max(
                  0,
                  Math.round(
                    (Date.now() - new Date(f.company.last_contacted_at).getTime()) / 86_400_000
                  )
                )
              : null;

            return (
              <div key={f.id} className="p-4 flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      to={`/leads/${f.company_id}`}
                      className="font-semibold text-sm hover:text-[var(--accent)]"
                    >
                      {f.company.name}
                    </Link>
                    <Badge className="bg-[var(--bg)] border-[var(--border)]">
                      #{f.sequence_number} ({f.type})
                    </Badge>
                    {f.company.primary_channel && (
                      <Badge className="bg-[var(--bg)] border-[var(--border)] capitalize">
                        {f.company.primary_channel}
                      </Badge>
                    )}
                  </div>
                  <p className="text-xs text-[var(--muted)] font-mono">
                    Due: {formatDateOnly(f.due_at, profile?.timezone)}
                    {daysSinceLast !== null ? ` • ${daysSinceLast}d since last contact` : ''}
                    {f.note ? ` • ${f.note}` : ''}
                  </p>
                </div>

                {f.status === 'scheduled' && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Button
                      size="sm"
                      onClick={() => handleGenerateFollowup(f)}
                      loading={generatingId === f.id}
                    >
                      <Sparkles className="h-3.5 w-3.5" /> Generate Follow-up
                    </Button>
                    <Button size="sm" variant="secondary" onClick={() => handleMarkDone(f)}>
                      <Check className="h-3.5 w-3.5" /> Done
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => handleSnooze(f, 1)}>
                      +1d
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => handleSnooze(f, 3)}>
                      +3d
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => handleSnooze(f, 7)}>
                      +7d
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        setRescheduleTarget(f);
                        setRescheduleDate(f.due_at.slice(0, 10));
                      }}
                    >
                      <Clock className="h-3.5 w-3.5" />
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => handleSkip(f)}>
                      <SkipForward className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                )}
              </div>
            );
          })}
        </Card>
      )}

      {/* Generated Follow-up Modal */}
      <Modal
        open={Boolean(generatedDraft)}
        onClose={() => setGeneratedDraft(null)}
        title={`Follow-up Draft for ${generatedDraft?.followup.company.name ?? ''}`}
        maxWidth="max-w-lg"
      >
        {generatedDraft && (
          <div className="space-y-4">
            {generatedDraft.message.subject && (
              <p className="text-xs font-medium">Subject: {generatedDraft.message.subject}</p>
            )}
            <div className="rounded-[12px] border border-[var(--border)] bg-[var(--bg)] p-4 text-sm whitespace-pre-wrap">
              {generatedDraft.message.body}
            </div>
            <div className="flex justify-end gap-2">
              <Button
                variant="secondary"
                onClick={() => {
                  const text = generatedDraft.message.subject
                    ? `Subject: ${generatedDraft.message.subject}\n\n${generatedDraft.message.body}`
                    : generatedDraft.message.body;
                  navigator.clipboard.writeText(text);
                  toast.success('Copied');
                }}
              >
                <Copy className="h-4 w-4" /> Copy
              </Button>
              <Button
                onClick={() => {
                  setMarkSentTarget({
                    company: generatedDraft.followup.company,
                    message: generatedDraft.message,
                  });
                  setGeneratedDraft(null);
                }}
              >
                <CheckCircle2 className="h-4 w-4" /> Mark as Sent
              </Button>
            </div>
          </div>
        )}
      </Modal>

      <Modal
        open={Boolean(rescheduleTarget)}
        onClose={() => setRescheduleTarget(null)}
        title="Reschedule Follow-up"
        maxWidth="max-w-xs"
      >
        <div className="space-y-4">
          <Input
            type="date"
            value={rescheduleDate}
            onChange={(e) => setRescheduleDate(e.target.value)}
          />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setRescheduleTarget(null)}>
              Cancel
            </Button>
            <Button onClick={handleReschedule}>Save</Button>
          </div>
        </div>
      </Modal>

      <MarkAsSentModal
        open={Boolean(markSentTarget)}
        onClose={() => setMarkSentTarget(null)}
        company={markSentTarget?.company as Company}
        message={markSentTarget?.message ?? null}
        onSuccess={refetch}
      />
    </div>
  );
}
