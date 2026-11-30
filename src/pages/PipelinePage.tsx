import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  KeyboardSensor,
  useSensor,
  useSensors,
  useDroppable,
  useDraggable,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import { addDays } from 'date-fns';
import { ChevronDown, ChevronRight, Kanban as KanbanIcon } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabase';
import {
  DEFAULT_FOLLOWUP_INTERVALS,
  KANBAN_STAGE_GROUPS,
  SENT_STATUSES,
  STATUS_MAP,
} from '@/lib/constants';
import { formatDateOnly } from '@/lib/utils';
import type { Company, LeadStatus, Tag } from '@/types/database';
import { Input, Label, Select } from '@/components/ui/Input';
import { ScoreRing } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { PageSkeleton } from '@/components/ui/Skeleton';

interface PipelineCompany extends Company {
  lead_tags: Array<{ tag: Tag }>;
}

function KanbanCard({ company }: { company: PipelineCompany }) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: company.id,
  });

  const style = transform
    ? { transform: `translate3d(${transform.x}px, ${transform.y}px, 0)` }
    : undefined;

  const daysInStage = Math.max(
    0,
    Math.floor((Date.now() - new Date(company.updated_at).getTime()) / 86_400_000)
  );
  const isOverdue = company.next_followup_at && new Date(company.next_followup_at) < new Date();

  return (
    <div
      ref={setNodeRef}
      style={style}
      {...listeners}
      {...attributes}
      className={`rounded-[12px] border border-[var(--border)] bg-[var(--surface)] p-3 space-y-2 cursor-grab active:cursor-grabbing hover:border-[var(--accent)]/50 transition-colors ${
        isDragging ? 'opacity-40' : ''
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <Link
          to={`/leads/${company.id}`}
          onClick={(e) => e.stopPropagation()}
          className="text-xs font-semibold hover:text-[var(--accent)] line-clamp-2"
        >
          {company.name}
        </Link>
        <ScoreRing score={company.lead_score} size={30} />
      </div>
      <div className="flex items-center justify-between text-[11px] text-[var(--muted)]">
        <span className="capitalize">{company.primary_channel || 'no channel'}</span>
        <span className="font-mono">{daysInStage}d in stage</span>
      </div>
      {company.next_followup_at && (
        <p
          className={`text-[11px] font-mono ${
            isOverdue ? 'text-[var(--danger)] font-semibold' : 'text-[var(--muted)]'
          }`}
        >
          Follow-up: {formatDateOnly(company.next_followup_at)}
        </p>
      )}
    </div>
  );
}

function KanbanColumn({
  status,
  items,
}: {
  status: LeadStatus;
  items: PipelineCompany[];
}) {
  const { setNodeRef, isOver } = useDroppable({ id: status });
  const meta = STATUS_MAP[status];

  return (
    <div
      ref={setNodeRef}
      className={`w-64 shrink-0 snap-start rounded-[14px] border p-2.5 flex flex-col gap-2.5 min-h-[340px] transition-colors ${
        isOver
          ? 'border-[var(--accent)] bg-[var(--accent)]/5'
          : 'border-[var(--border)] bg-[var(--bg)]'
      }`}
    >
      <div className="flex items-center justify-between px-1">
        <span className="text-xs font-semibold truncate">{meta.label}</span>
        <span className="text-[11px] font-mono px-1.5 py-0.5 rounded bg-[var(--elevated)] text-[var(--muted)]">
          {items.length}
        </span>
      </div>
      <div className="space-y-2 flex-1">
        {items.map((c) => (
          <KanbanCard key={c.id} company={c} />
        ))}
      </div>
    </div>
  );
}

export function PipelinePage() {
  const { user, profile } = useAuth();
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const [industryFilter, setIndustryFilter] = useState('');
  const [countryFilter, setCountryFilter] = useState('');
  const [tagFilter, setTagFilter] = useState('');
  const [activeId, setActiveId] = useState<string | null>(null);

  const [followupPrompt, setFollowupPrompt] = useState<{
    company: PipelineCompany;
    targetStatus: LeadStatus;
  } | null>(null);
  const [followupDate, setFollowupDate] = useState(() =>
    addDays(new Date(), profile?.default_followup_intervals?.[0] ?? DEFAULT_FOLLOWUP_INTERVALS[0])
      .toISOString()
      .slice(0, 10)
  );

  const [lostPrompt, setLostPrompt] = useState<{
    company: PipelineCompany;
    targetStatus: LeadStatus;
  } | null>(null);
  const [lostReason, setLostReason] = useState('');

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor)
  );

  const { data, isLoading, refetch } = useQuery({
    queryKey: ['pipeline_leads', user?.id],
    enabled: Boolean(user),
    queryFn: async () => {
      const [{ data: companies }, { data: tags }] = await Promise.all([
        supabase
          .from('companies')
          .select('*, lead_tags(tag:tags(*))')
          .is('archived_at', null)
          .order('updated_at', { ascending: false }),
        supabase.from('tags').select('*').order('name'),
      ]);
      return {
        companies: (companies as PipelineCompany[]) ?? [],
        tags: (tags as Tag[]) ?? [],
      };
    },
  });

  const companies = data?.companies ?? [];
  const tags = data?.tags ?? [];

  const filtered = useMemo(() => {
    return companies.filter((c) => {
      if (industryFilter && c.industry !== industryFilter) return false;
      if (countryFilter && c.country !== countryFilter) return false;
      if (tagFilter && !c.lead_tags?.some((lt) => lt.tag?.id === tagFilter)) return false;
      return true;
    });
  }, [companies, industryFilter, countryFilter, tagFilter]);

  const industries = useMemo(
    () => Array.from(new Set(companies.map((c) => c.industry).filter(Boolean) as string[])),
    [companies]
  );
  const countries = useMemo(
    () => Array.from(new Set(companies.map((c) => c.country).filter(Boolean) as string[])),
    [companies]
  );

  const commitMove = async (
    company: PipelineCompany,
    targetStatus: LeadStatus,
    reason?: string | null,
    nextFollowupIso?: string | null
  ) => {
    if (!user) return;
    await supabase
      .from('companies')
      .update({
        status: targetStatus,
        ...(reason !== undefined ? { lost_reason: reason } : {}),
      })
      .eq('id', company.id);

    await supabase.from('activities').insert({
      user_id: user.id,
      company_id: company.id,
      type: 'status_changed',
      description: `Moved from ${STATUS_MAP[company.status].label} to ${STATUS_MAP[targetStatus].label}${
        reason ? ` (${reason})` : ''
      }`,
      metadata: { from: company.status, to: targetStatus, reason },
    });

    if (nextFollowupIso) {
      await supabase.from('followups').insert({
        user_id: user.id,
        company_id: company.id,
        due_at: nextFollowupIso,
        sequence_number: (company.followups_sent_count ?? 0) + 1,
        type: 'first',
        status: 'scheduled',
      });
    }

    toast.success(`Moved "${company.name}" to ${STATUS_MAP[targetStatus].label}`);
    refetch();
  };

  const handleDragStart = (e: DragStartEvent) => {
    setActiveId(String(e.active.id));
  };

  const handleDragEnd = (e: DragEndEvent) => {
    setActiveId(null);
    const { active, over } = e;
    if (!over) return;
    const company = companies.find((c) => c.id === String(active.id));
    const targetStatus = String(over.id) as LeadStatus;
    if (!company || company.status === targetStatus) return;

    if (targetStatus === 'lost' || targetStatus === 'not_interested') {
      setLostReason('');
      setLostPrompt({ company, targetStatus });
      return;
    }

    if (SENT_STATUSES.includes(targetStatus) && !company.next_followup_at) {
      setFollowupPrompt({ company, targetStatus });
      return;
    }

    commitMove(company, targetStatus);
  };

  if (isLoading) return <PageSkeleton />;

  const activeCompany = companies.find((c) => c.id === activeId) ?? null;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <KanbanIcon className="h-6 w-6 text-[var(--accent)]" />
            Pipeline
          </h1>
          <p className="text-sm text-[var(--muted)] mt-0.5">
            Drag leads across stages. Changes update the timeline automatically.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Select
            value={industryFilter}
            onChange={(e) => setIndustryFilter(e.target.value)}
            className="h-9 text-xs w-36"
          >
            <option value="">All Industries</option>
            {industries.map((ind) => (
              <option key={ind} value={ind}>
                {ind}
              </option>
            ))}
          </Select>
          <Select
            value={countryFilter}
            onChange={(e) => setCountryFilter(e.target.value)}
            className="h-9 text-xs w-36"
          >
            <option value="">All Countries</option>
            {countries.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </Select>
          {tags.length > 0 && (
            <Select
              value={tagFilter}
              onChange={(e) => setTagFilter(e.target.value)}
              className="h-9 text-xs w-32"
            >
              <option value="">All Tags</option>
              {tags.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </Select>
          )}
        </div>
      </div>

      <DndContext sensors={sensors} onDragStart={handleDragStart} onDragEnd={handleDragEnd}>
        <div className="space-y-6">
          {KANBAN_STAGE_GROUPS.map((group) => {
            const collapsed = Boolean(collapsedGroups[group.id]);
            const groupCount = filtered.filter((c) => group.statuses.includes(c.status)).length;
            return (
              <div key={group.id} className="space-y-3">
                <button
                  type="button"
                  onClick={() =>
                    setCollapsedGroups({ ...collapsedGroups, [group.id]: !collapsed })
                  }
                  className="flex items-center gap-2 text-sm font-semibold hover:text-[var(--accent)] cursor-pointer"
                >
                  {collapsed ? (
                    <ChevronRight className="h-4 w-4" />
                  ) : (
                    <ChevronDown className="h-4 w-4" />
                  )}
                  <span>{group.title}</span>
                  <span className="font-mono text-xs text-[var(--muted)]">({groupCount})</span>
                </button>

                {!collapsed && (
                  <div className="flex gap-3 overflow-x-auto pb-3 snap-x">
                    {group.statuses.map((st) => (
                      <KanbanColumn
                        key={st}
                        status={st}
                        items={filtered.filter((c) => c.status === st)}
                      />
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <DragOverlay>
          {activeCompany ? (
            <div className="w-60 rounded-[12px] border border-[var(--accent)] bg-[var(--surface)] p-3 shadow-2xl">
              <p className="text-xs font-semibold">{activeCompany.name}</p>
            </div>
          ) : null}
        </DragOverlay>
      </DndContext>

      <Modal
        open={Boolean(followupPrompt)}
        onClose={() => setFollowupPrompt(null)}
        title="Schedule Follow-up?"
        description="You moved this lead into a contacted stage. Set a follow-up date."
        maxWidth="max-w-sm"
      >
        <div className="space-y-4">
          <div>
            <Label>Follow-up Date</Label>
            <Input
              type="date"
              value={followupDate}
              onChange={(e) => setFollowupDate(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button
              variant="secondary"
              onClick={() => {
                if (followupPrompt) commitMove(followupPrompt.company, followupPrompt.targetStatus);
                setFollowupPrompt(null);
              }}
            >
              Skip
            </Button>
            <Button
              onClick={() => {
                if (followupPrompt) {
                  commitMove(
                    followupPrompt.company,
                    followupPrompt.targetStatus,
                    undefined,
                    followupDate ? new Date(`${followupDate}T09:00:00`).toISOString() : null
                  );
                }
                setFollowupPrompt(null);
              }}
            >
              Move & Schedule
            </Button>
          </div>
        </div>
      </Modal>

      <Modal
        open={Boolean(lostPrompt)}
        onClose={() => setLostPrompt(null)}
        title="Reason for Closing Lead"
        maxWidth="max-w-sm"
      >
        <div className="space-y-4">
          <Input
            value={lostReason}
            onChange={(e) => setLostReason(e.target.value)}
            placeholder="e.g. No budget, went with competitor"
          />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setLostPrompt(null)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                if (lostPrompt) {
                  commitMove(lostPrompt.company, lostPrompt.targetStatus, lostReason.trim() || null);
                }
                setLostPrompt(null);
              }}
            >
              Confirm
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
