import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import Papa from 'papaparse';
import {
  Search,
  LayoutGrid,
  List,
  Plus,
  Download,
  Upload,
  Trash2,
  Bookmark,
  X,
  SlidersHorizontal,
  ChevronLeft,
  ChevronRight,
  Users,
} from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabase';
import { CHANNELS, LEAD_STATUSES } from '@/lib/constants';
import { formatDateOnly } from '@/lib/utils';
import type {
  Company,
  Contact,
  LeadStatus,
  SavedFilterView,
  Tag,
} from '@/types/database';
import { Button } from '@/components/ui/Button';
import { Input, Select } from '@/components/ui/Input';
import { Card } from '@/components/ui/Card';
import { Badge, ScoreRing, StatusBadge } from '@/components/ui/Badge';
import { EmptyState } from '@/components/ui/EmptyState';
import { ConfirmDialog, Modal } from '@/components/ui/Modal';
import { Skeleton } from '@/components/ui/Skeleton';
import { CsvImportModal } from '@/components/leads/CsvImportModal';

interface LeadRow extends Company {
  contacts: Contact[];
  lead_tags: Array<{ tag: Tag }>;
}

const PAGE_SIZE = 20;

export function AllLeadsPage() {
  const { user, profile } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();

  const [viewMode, setViewMode] = useState<'table' | 'cards'>('table');
  const [search, setSearch] = useState(searchParams.get('q') ?? '');
  const [debouncedSearch, setDebouncedSearch] = useState(search);
  const [statusFilter, setStatusFilter] = useState<string>(searchParams.get('status') ?? '');
  const [channelFilter, setChannelFilter] = useState<string>(searchParams.get('channel') ?? '');
  const [scoreMin, setScoreMin] = useState<string>(searchParams.get('scoreMin') ?? '');
  const [followupFilter, setFollowupFilter] = useState<string>(searchParams.get('followup') ?? '');
  const [tagFilter, setTagFilter] = useState<string>('');
  const [sortBy, setSortBy] = useState<'updated_at' | 'lead_score' | 'name' | 'next_followup_at'>('updated_at');
  const [sortAsc, setSortAsc] = useState(false);
  const [page, setPage] = useState(0);

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [showFilters, setShowFilters] = useState(false);
  const [showCols, setShowCols] = useState(false);
  const [visibleCols, setVisibleCols] = useState({
    contact: true,
    industry: true,
    country: true,
    score: true,
    channel: true,
    lastContacted: true,
    nextFollowup: true,
    tags: true,
  });

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [saveViewOpen, setSaveViewOpen] = useState(false);
  const [viewName, setViewName] = useState('');

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(search.trim());
      setPage(0);
    }, 250);
    return () => clearTimeout(t);
  }, [search]);

  const { data: tags = [] } = useQuery({
    queryKey: ['tags', user?.id],
    enabled: Boolean(user),
    queryFn: async () => {
      const { data } = await supabase.from('tags').select('*').order('name');
      return (data as Tag[]) ?? [];
    },
  });

  const { data: savedViews = [], refetch: refetchViews } = useQuery({
    queryKey: ['saved_filter_views', user?.id],
    enabled: Boolean(user),
    queryFn: async () => {
      const { data } = await supabase.from('saved_filter_views').select('*').order('name');
      return (data as SavedFilterView[]) ?? [];
    },
  });

  const { data: leadsResult, isLoading, refetch } = useQuery({
    queryKey: [
      'leads',
      user?.id,
      debouncedSearch,
      statusFilter,
      channelFilter,
      scoreMin,
      followupFilter,
      tagFilter,
      sortBy,
      sortAsc,
      page,
    ],
    enabled: Boolean(user),
    queryFn: async () => {
      let query = supabase
        .from('companies')
        .select('*, contacts(*), lead_tags(tag:tags(*))', { count: 'exact' })
        .is('archived_at', null);

      if (debouncedSearch) {
        query = query.or(
          `name.ilike.%${debouncedSearch}%,domain.ilike.%${debouncedSearch}%,industry.ilike.%${debouncedSearch}%`
        );
      }
      if (statusFilter) {
        query = query.eq('status', statusFilter);
      }
      if (channelFilter) {
        query = query.eq('primary_channel', channelFilter);
      }
      if (scoreMin) {
        query = query.gte('lead_score', Number(scoreMin));
      }
      if (followupFilter === 'overdue') {
        query = query.lt('next_followup_at', new Date().toISOString());
      } else if (followupFilter === 'today') {
        const start = new Date();
        start.setHours(0, 0, 0, 0);
        const end = new Date();
        end.setHours(23, 59, 59, 999);
        query = query
          .gte('next_followup_at', start.toISOString())
          .lte('next_followup_at', end.toISOString());
      }

      const from = page * PAGE_SIZE;
      const to = from + PAGE_SIZE - 1;
      query = query.order(sortBy, { ascending: sortAsc, nullsFirst: false }).range(from, to);

      const { data, count, error } = await query;
      if (error) throw error;

      let rows = (data as LeadRow[]) ?? [];
      if (tagFilter) {
        rows = rows.filter((r) => r.lead_tags?.some((lt) => lt.tag?.id === tagFilter));
      }
      return { rows, count: count ?? 0 };
    },
  });

  const leads = leadsResult?.rows ?? [];
  const totalCount = leadsResult?.count ?? 0;
  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));

  const activeChips = useMemo(() => {
    const chips: Array<{ key: string; label: string; clear: () => void }> = [];
    if (statusFilter) {
      chips.push({ key: 'status', label: `Status: ${statusFilter}`, clear: () => setStatusFilter('') });
    }
    if (channelFilter) {
      chips.push({ key: 'channel', label: `Channel: ${channelFilter}`, clear: () => setChannelFilter('') });
    }
    if (scoreMin) {
      chips.push({ key: 'score', label: `Score >= ${scoreMin}`, clear: () => setScoreMin('') });
    }
    if (followupFilter) {
      chips.push({
        key: 'followup',
        label: `Follow-up: ${followupFilter}`,
        clear: () => setFollowupFilter(''),
      });
    }
    if (tagFilter) {
      const t = tags.find((x) => x.id === tagFilter);
      chips.push({
        key: 'tag',
        label: `Tag: ${t?.name ?? tagFilter}`,
        clear: () => setTagFilter(''),
      });
    }
    return chips;
  }, [statusFilter, channelFilter, scoreMin, followupFilter, tagFilter, tags]);

  const toggleSelectAll = () => {
    if (selectedIds.length === leads.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(leads.map((l) => l.id));
    }
  };

  const handleBulkStatus = async (nextStatus: LeadStatus) => {
    if (!nextStatus || selectedIds.length === 0) return;
    const { error } = await supabase
      .from('companies')
      .update({ status: nextStatus })
      .in('id', selectedIds);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success(`Updated ${selectedIds.length} leads`);
    setSelectedIds([]);
    refetch();
  };

  const handleBulkTag = async (tagId: string) => {
    if (!user || !tagId || selectedIds.length === 0) return;
    const rows = selectedIds.map((company_id) => ({
      company_id,
      tag_id: tagId,
      user_id: user.id,
    }));
    const { error } = await supabase.from('lead_tags').upsert(rows, { onConflict: 'company_id,tag_id' });
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success(`Tagged ${selectedIds.length} leads`);
    setSelectedIds([]);
    refetch();
  };

  const handleBulkArchive = async () => {
    const ids = [...selectedIds];
    const { error } = await supabase
      .from('companies')
      .update({ archived_at: new Date().toISOString() })
      .in('id', ids);
    if (error) {
      toast.error(error.message);
      return;
    }
    setDeleteOpen(false);
    setSelectedIds([]);
    refetch();
    toast.success(`Archived ${ids.length} lead(s)`, {
      action: {
        label: 'Undo',
        onClick: async () => {
          await supabase.from('companies').update({ archived_at: null }).in('id', ids);
          refetch();
        },
      },
    });
  };

  const handleExportCsv = () => {
    const target = selectedIds.length > 0 ? leads.filter((l) => selectedIds.includes(l.id)) : leads;
    const csv = Papa.unparse(
      target.map((l) => {
        const primary = l.contacts?.find((c) => c.is_primary) ?? l.contacts?.[0];
        return {
          name: l.name,
          website: l.website ?? '',
          industry: l.industry ?? '',
          country: l.country ?? '',
          status: l.status,
          lead_score: l.lead_score ?? '',
          primary_channel: l.primary_channel ?? '',
          contact_name: primary?.full_name ?? '',
          contact_email: primary?.email ?? '',
          contact_phone: primary?.phone ?? '',
          messages_sent: l.messages_sent_count,
          replies_received: l.replies_received_count,
          next_followup_at: l.next_followup_at ?? '',
        };
      })
    );
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `leadflow-leads-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSaveView = async () => {
    if (!user || !viewName.trim()) return;
    await supabase.from('saved_filter_views').insert({
      user_id: user.id,
      name: viewName.trim(),
      filters: { statusFilter, channelFilter, scoreMin, followupFilter, tagFilter },
    });
    setViewName('');
    setSaveViewOpen(false);
    refetchViews();
    toast.success('Filter view saved');
  };

  const applyView = (v: SavedFilterView) => {
    const f = v.filters as Record<string, string>;
    setStatusFilter(f.statusFilter ?? '');
    setChannelFilter(f.channelFilter ?? '');
    setScoreMin(f.scoreMin ?? '');
    setFollowupFilter(f.followupFilter ?? '');
    setTagFilter(f.tagFilter ?? '');
    setSearchParams({});
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">All Leads</h1>
          <p className="text-sm text-[var(--muted)] mt-0.5">
            {totalCount} active lead{totalCount === 1 ? '' : 's'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" size="sm" onClick={() => setImportOpen(true)}>
            <Upload className="h-4 w-4" /> Import CSV
          </Button>
          <Button variant="secondary" size="sm" onClick={handleExportCsv}>
            <Download className="h-4 w-4" /> Export CSV
          </Button>
          <Button size="sm" onClick={() => navigate('/leads/new')}>
            <Plus className="h-4 w-4" /> Add Lead
          </Button>
        </div>
      </div>

      {/* Search, View Toggle, Filters Bar */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="h-4 w-4 text-[var(--muted)] absolute left-3 top-3" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search company, domain, or industry..."
            className="pl-9"
          />
        </div>

        <Button variant="secondary" size="sm" onClick={() => setShowFilters(!showFilters)}>
          <SlidersHorizontal className="h-4 w-4" /> Filters
        </Button>

        <Button variant="secondary" size="sm" onClick={() => setSaveViewOpen(true)}>
          <Bookmark className="h-4 w-4" /> Save View
        </Button>

        <div className="relative">
          <Button variant="secondary" size="sm" onClick={() => setShowCols(!showCols)}>
            Columns
          </Button>
          {showCols && (
            <div className="absolute right-0 mt-2 w-48 rounded-[12px] border border-[var(--border)] bg-[var(--surface)] p-2 shadow-xl z-20 space-y-1">
              {Object.entries(visibleCols).map(([key, val]) => (
                <label key={key} className="flex items-center gap-2 px-2 py-1 text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={val}
                    onChange={(e) => setVisibleCols({ ...visibleCols, [key]: e.target.checked })}
                    className="accent-[var(--accent)]"
                  />
                  <span className="capitalize">{key}</span>
                </label>
              ))}
            </div>
          )}
        </div>

        <div className="inline-flex rounded-[10px] border border-[var(--border)] bg-[var(--surface)] p-0.5">
          <button
            type="button"
            aria-label="Table view"
            onClick={() => setViewMode('table')}
            className={`p-2 rounded-lg cursor-pointer ${
              viewMode === 'table' ? 'bg-[var(--elevated)] text-[var(--accent)]' : 'text-[var(--muted)]'
            }`}
          >
            <List className="h-4 w-4" />
          </button>
          <button
            type="button"
            aria-label="Card view"
            onClick={() => setViewMode('cards')}
            className={`p-2 rounded-lg cursor-pointer ${
              viewMode === 'cards' ? 'bg-[var(--elevated)] text-[var(--accent)]' : 'text-[var(--muted)]'
            }`}
          >
            <LayoutGrid className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Saved Views */}
      {savedViews.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-[var(--muted)]">Saved views:</span>
          {savedViews.map((v) => (
            <button
              key={v.id}
              type="button"
              onClick={() => applyView(v)}
              className="px-2.5 py-1 rounded-full border border-[var(--border)] bg-[var(--surface)] text-xs hover:border-[var(--accent)] transition-colors cursor-pointer"
            >
              {v.name}
            </button>
          ))}
        </div>
      )}

      {/* Filter Panel */}
      {showFilters && (
        <Card className="p-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
              <option value="">All Statuses</option>
              {LEAD_STATUSES.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </Select>
            <Select value={channelFilter} onChange={(e) => setChannelFilter(e.target.value)}>
              <option value="">All Channels</option>
              {CHANNELS.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </Select>
            <Select value={scoreMin} onChange={(e) => setScoreMin(e.target.value)}>
              <option value="">Any Score</option>
              <option value="70">High (70+)</option>
              <option value="40">Medium+ (40+)</option>
            </Select>
            <Select value={followupFilter} onChange={(e) => setFollowupFilter(e.target.value)}>
              <option value="">Any Follow-up</option>
              <option value="overdue">Overdue</option>
              <option value="today">Due Today</option>
            </Select>
            <Select value={tagFilter} onChange={(e) => setTagFilter(e.target.value)}>
              <option value="">All Tags</option>
              {tags.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </Select>
          </div>
        </Card>
      )}

      {/* Active Filter Chips */}
      {activeChips.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          {activeChips.map((chip) => (
            <Badge key={chip.key} className="bg-[var(--elevated)] border-[var(--border)] text-[var(--text)]">
              {chip.label}
              <button type="button" onClick={chip.clear} className="ml-1 hover:text-[var(--danger)] cursor-pointer">
                <X className="h-3 w-3" />
              </button>
            </Badge>
          ))}
        </div>
      )}

      {/* Bulk Action Bar */}
      {selectedIds.length > 0 && (
        <div className="rounded-[12px] border border-[var(--accent)]/40 bg-[var(--accent)]/10 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs font-medium">{selectedIds.length} selected</span>
          <div className="flex flex-wrap items-center gap-2">
            <Select
              className="h-8 text-xs w-44"
              value=""
              onChange={(e) => handleBulkStatus(e.target.value as LeadStatus)}
            >
              <option value="">Change Status...</option>
              {LEAD_STATUSES.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </Select>
            {tags.length > 0 && (
              <Select
                className="h-8 text-xs w-36"
                value=""
                onChange={(e) => handleBulkTag(e.target.value)}
              >
                <option value="">Add Tag...</option>
                {tags.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </Select>
            )}
            <Button size="sm" variant="danger" onClick={() => setDeleteOpen(true)}>
              <Trash2 className="h-3.5 w-3.5" /> Archive
            </Button>
          </div>
        </div>
      )}

      {/* Content */}
      {isLoading ? (
        <div className="space-y-3">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-14 w-full" />
          ))}
        </div>
      ) : leads.length === 0 ? (
        <EmptyState
          icon={Users}
          title="No leads match your view"
          description="Add a company manually, paste research into AI Research, or import a CSV to get started."
          action={
            <Button onClick={() => navigate('/leads/new')}>
              <Plus className="h-4 w-4" /> Add Your First Lead
            </Button>
          }
        />
      ) : viewMode === 'cards' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {leads.map((lead) => {
            const primary = lead.contacts?.find((c) => c.is_primary) ?? lead.contacts?.[0];
            return (
              <Card key={lead.id} className="p-4 flex flex-col justify-between gap-3 hover:border-[var(--accent)]/50 transition-colors">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <Link to={`/leads/${lead.id}`} className="font-semibold text-sm hover:text-[var(--accent)] truncate block">
                      {lead.name}
                    </Link>
                    <p className="text-xs text-[var(--muted)] font-mono truncate">
                      {lead.domain || lead.industry || '—'}
                    </p>
                  </div>
                  <ScoreRing score={lead.lead_score} size={38} />
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge status={lead.status} />
                  {lead.primary_channel && (
                    <Badge className="bg-[var(--bg)] border-[var(--border)] text-[var(--muted)] capitalize">
                      {lead.primary_channel}
                    </Badge>
                  )}
                </div>
                <div className="text-xs text-[var(--muted)] flex items-center justify-between pt-2 border-t border-[var(--border)]">
                  <span className="truncate">{primary?.full_name || 'No contact'}</span>
                  <span className="font-mono">
                    {formatDateOnly(lead.next_followup_at, profile?.timezone)}
                  </span>
                </div>
              </Card>
            );
          })}
        </div>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[var(--border)] bg-[var(--bg)] text-xs text-[var(--muted)]">
                <tr>
                  <th className="p-3 w-10">
                    <input
                      type="checkbox"
                      checked={leads.length > 0 && selectedIds.length === leads.length}
                      onChange={toggleSelectAll}
                      aria-label="Select all leads"
                      className="accent-[var(--accent)]"
                    />
                  </th>
                  <th
                    className="p-3 cursor-pointer hover:text-[var(--text)]"
                    onClick={() => {
                      setSortBy('name');
                      setSortAsc(sortBy === 'name' ? !sortAsc : true);
                    }}
                  >
                    Company
                  </th>
                  {visibleCols.contact && <th className="p-3">Primary Contact</th>}
                  {visibleCols.industry && <th className="p-3">Industry</th>}
                  {visibleCols.country && <th className="p-3">Country</th>}
                  <th className="p-3">Status</th>
                  {visibleCols.score && (
                    <th
                      className="p-3 cursor-pointer hover:text-[var(--text)]"
                      onClick={() => {
                        setSortBy('lead_score');
                        setSortAsc(sortBy === 'lead_score' ? !sortAsc : false);
                      }}
                    >
                      Score
                    </th>
                  )}
                  {visibleCols.channel && <th className="p-3">Channel</th>}
                  {visibleCols.lastContacted && <th className="p-3">Last Contacted</th>}
                  {visibleCols.nextFollowup && (
                    <th
                      className="p-3 cursor-pointer hover:text-[var(--text)]"
                      onClick={() => {
                        setSortBy('next_followup_at');
                        setSortAsc(sortBy === 'next_followup_at' ? !sortAsc : true);
                      }}
                    >
                      Next Follow-up
                    </th>
                  )}
                  {visibleCols.tags && <th className="p-3">Tags</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {leads.map((lead) => {
                  const primary = lead.contacts?.find((c) => c.is_primary) ?? lead.contacts?.[0];
                  const isOverdue =
                    lead.next_followup_at && new Date(lead.next_followup_at) < new Date();
                  return (
                    <tr key={lead.id} className="hover:bg-[var(--elevated)]/40 transition-colors">
                      <td className="p-3">
                        <input
                          type="checkbox"
                          checked={selectedIds.includes(lead.id)}
                          onChange={(e) =>
                            setSelectedIds(
                              e.target.checked
                                ? [...selectedIds, lead.id]
                                : selectedIds.filter((id) => id !== lead.id)
                            )
                          }
                          aria-label={`Select ${lead.name}`}
                          className="accent-[var(--accent)]"
                        />
                      </td>
                      <td className="p-3">
                        <Link
                          to={`/leads/${lead.id}`}
                          className="font-medium hover:text-[var(--accent)] block"
                        >
                          {lead.name}
                        </Link>
                        {lead.domain && (
                          <span className="text-xs text-[var(--muted)] font-mono">{lead.domain}</span>
                        )}
                      </td>
                      {visibleCols.contact && (
                        <td className="p-3 text-xs">
                          {primary ? (
                            <div>
                              <p className="font-medium">{primary.full_name}</p>
                              <p className="text-[var(--muted)]">{primary.email || primary.job_title || ''}</p>
                            </div>
                          ) : (
                            <span className="text-[var(--muted)]">—</span>
                          )}
                        </td>
                      )}
                      {visibleCols.industry && (
                        <td className="p-3 text-xs text-[var(--muted)]">{lead.industry || '—'}</td>
                      )}
                      {visibleCols.country && (
                        <td className="p-3 text-xs text-[var(--muted)]">{lead.country || '—'}</td>
                      )}
                      <td className="p-3">
                        <StatusBadge status={lead.status} />
                      </td>
                      {visibleCols.score && (
                        <td className="p-3">
                          <ScoreRing score={lead.lead_score} size={34} />
                        </td>
                      )}
                      {visibleCols.channel && (
                        <td className="p-3 text-xs capitalize text-[var(--muted)]">
                          {lead.primary_channel || '—'}
                        </td>
                      )}
                      {visibleCols.lastContacted && (
                        <td className="p-3 text-xs font-mono text-[var(--muted)]">
                          {formatDateOnly(lead.last_contacted_at, profile?.timezone)}
                        </td>
                      )}
                      {visibleCols.nextFollowup && (
                        <td
                          className={`p-3 text-xs font-mono ${
                            isOverdue ? 'text-[var(--danger)] font-semibold' : 'text-[var(--muted)]'
                          }`}
                        >
                          {formatDateOnly(lead.next_followup_at, profile?.timezone)}
                        </td>
                      )}
                      {visibleCols.tags && (
                        <td className="p-3">
                          <div className="flex flex-wrap gap-1">
                            {lead.lead_tags?.map((lt) =>
                              lt.tag ? (
                                <span
                                  key={lt.tag.id}
                                  className="px-2 py-0.5 rounded-full text-[10px] border border-[var(--border)]"
                                  style={{ color: lt.tag.color }}
                                >
                                  {lt.tag.name}
                                </span>
                              ) : null
                            )}
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between text-xs text-[var(--muted)]">
          <span>
            Page {page + 1} of {totalPages}
          </span>
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="secondary"
              disabled={page === 0}
              onClick={() => setPage(page - 1)}
            >
              <ChevronLeft className="h-4 w-4" /> Prev
            </Button>
            <Button
              size="sm"
              variant="secondary"
              disabled={page + 1 >= totalPages}
              onClick={() => setPage(page + 1)}
            >
              Next <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        onConfirm={handleBulkArchive}
        title="Archive selected leads?"
        description={`You can restore archived leads within 30 days from Settings.`}
        confirmLabel="Archive"
        danger
      />

      <Modal open={saveViewOpen} onClose={() => setSaveViewOpen(false)} title="Save Filter View" maxWidth="max-w-sm">
        <div className="space-y-4">
          <Input
            value={viewName}
            onChange={(e) => setViewName(e.target.value)}
            placeholder="e.g. High Score SaaS Leads"
          />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setSaveViewOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleSaveView}>Save View</Button>
          </div>
        </div>
      </Modal>

      <CsvImportModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onComplete={() => {
          setImportOpen(false);
          queryClient.invalidateQueries({ queryKey: ['leads'] });
        }}
      />
    </div>
  );
}
