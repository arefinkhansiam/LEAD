import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ResponsiveContainer,
  ComposedChart,
  Bar,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import {
  LayoutDashboard,
  AlertCircle,
  MessageSquare,
  Sparkles,
  ArrowRight,
  Plus,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabase';
import { SENT_STATUSES, STATUS_MAP } from '@/lib/constants';
import { formatDateOnly, formatDateTime } from '@/lib/utils';
import type { Activity, Company, Conversation, ConversationMessage, Followup } from '@/types/database';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Select } from '@/components/ui/Input';
import { ScoreRing, StatusBadge } from '@/components/ui/Badge';
import { PageSkeleton } from '@/components/ui/Skeleton';

type RangeKey = '7d' | '30d' | '90d' | 'all';

const DONUT_COLORS = ['#71717A', '#38BDF8', '#F59E0B', '#C6F432', '#EF4444'];

export function DashboardPage() {
  const { user, profile } = useAuth();
  const [range, setRange] = useState<RangeKey>('30d');

  const { data, isLoading } = useQuery({
    queryKey: ['dashboard_data', user?.id],
    enabled: Boolean(user),
    queryFn: async () => {
      const [
        { data: companies },
        { data: followups },
        { data: conversations },
        { data: convMessages },
        { data: activities },
      ] = await Promise.all([
        supabase
          .from('companies')
          .select('*')
          .is('archived_at', null)
          .order('created_at', { ascending: false }),
        supabase
          .from('followups')
          .select('*, company:companies(id, name, status)')
          .eq('status', 'scheduled')
          .order('due_at', { ascending: true }),
        supabase
          .from('conversations')
          .select('*, company:companies(id, name)')
          .order('updated_at', { ascending: false })
          .limit(6),
        supabase
          .from('conversation_messages')
          .select('id, conversation_id, direction, occurred_at')
          .order('occurred_at', { ascending: true }),
        supabase
          .from('activities')
          .select('*, company:companies(id, name)')
          .order('occurred_at', { ascending: false })
          .limit(8),
      ]);

      return {
        companies: (companies as Company[]) ?? [],
        followups: (followups as Array<Followup & { company: Pick<Company, 'id' | 'name' | 'status'> }>) ?? [],
        conversations: (conversations as Array<Conversation & { company: Pick<Company, 'id' | 'name'> }>) ?? [],
        convMessages: (convMessages as Pick<ConversationMessage, 'id' | 'conversation_id' | 'direction' | 'occurred_at'>[]) ?? [],
        activities: (activities as Array<Activity & { company: Pick<Company, 'id' | 'name'> }>) ?? [],
      };
    },
  });

  const now = Date.now();
  const rangeDays = range === '7d' ? 7 : range === '30d' ? 30 : range === '90d' ? 90 : null;
  const cutoff = rangeDays ? now - rangeDays * 86_400_000 : 0;
  const prevCutoff = rangeDays ? cutoff - rangeDays * 86_400_000 : 0;

  const companies = data?.companies ?? [];
  const followups = data?.followups ?? [];
  const convMessages = data?.convMessages ?? [];

  const inRange = useMemo(
    () => companies.filter((c) => !rangeDays || new Date(c.created_at).getTime() >= cutoff),
    [companies, rangeDays, cutoff]
  );

  const prevRange = useMemo(
    () =>
      rangeDays
        ? companies.filter((c) => {
            const t = new Date(c.created_at).getTime();
            return t >= prevCutoff && t < cutoff;
          })
        : [],
    [companies, rangeDays, cutoff, prevCutoff]
  );

  if (isLoading) return <PageSkeleton />;

  const deltaLabel = (curr: number, prev: number) => {
    if (!rangeDays) return 'All time';
    const diff = curr - prev;
    return `${diff >= 0 ? '+' : ''}${diff} vs prev ${range}`;
  };

  const statCards = [
    {
      label: 'Total Leads',
      value: inRange.length,
      delta: deltaLabel(inRange.length, prevRange.length),
      to: '/leads',
    },
    {
      label: 'New Leads',
      value: inRange.filter((c) => c.status === 'new_lead').length,
      delta: deltaLabel(
        inRange.filter((c) => c.status === 'new_lead').length,
        prevRange.filter((c) => c.status === 'new_lead').length
      ),
      to: '/leads?status=new_lead',
    },
    {
      label: 'Contacted',
      value: inRange.filter((c) => SENT_STATUSES.includes(c.status)).length,
      delta: deltaLabel(
        inRange.filter((c) => SENT_STATUSES.includes(c.status)).length,
        prevRange.filter((c) => SENT_STATUSES.includes(c.status)).length
      ),
      to: '/leads?status=contacted',
    },
    {
      label: 'Replies Received',
      value: inRange.reduce((sum, c) => sum + (c.replies_received_count ?? 0), 0),
      delta: deltaLabel(
        inRange.reduce((sum, c) => sum + (c.replies_received_count ?? 0), 0),
        prevRange.reduce((sum, c) => sum + (c.replies_received_count ?? 0), 0)
      ),
      to: '/leads?status=reply_received',
    },
    {
      label: 'Interested',
      value: inRange.filter((c) => c.status === 'interested').length,
      delta: deltaLabel(
        inRange.filter((c) => c.status === 'interested').length,
        prevRange.filter((c) => c.status === 'interested').length
      ),
      to: '/leads?status=interested',
    },
    {
      label: 'Follow-ups Due',
      value: followups.filter((f) => new Date(f.due_at).getTime() <= now + 86_400_000).length,
      delta: 'Scheduled <= 24h',
      to: '/followups',
    },
    {
      label: 'Meetings Booked',
      value: inRange.filter((c) => c.status === 'meeting_scheduled').length,
      delta: deltaLabel(
        inRange.filter((c) => c.status === 'meeting_scheduled').length,
        prevRange.filter((c) => c.status === 'meeting_scheduled').length
      ),
      to: '/leads?status=meeting_scheduled',
    },
    {
      label: 'Converted Clients',
      value: inRange.filter((c) => c.status === 'converted_won').length,
      delta: deltaLabel(
        inRange.filter((c) => c.status === 'converted_won').length,
        prevRange.filter((c) => c.status === 'converted_won').length
      ),
      to: '/leads?status=converted_won',
    },
    {
      label: 'Lost Leads',
      value: inRange.filter((c) => c.status === 'lost' || c.status === 'not_interested').length,
      delta: deltaLabel(
        inRange.filter((c) => c.status === 'lost' || c.status === 'not_interested').length,
        prevRange.filter((c) => c.status === 'lost' || c.status === 'not_interested').length
      ),
      to: '/leads?status=lost',
    },
  ];

  // Today Panel
  const overdueFollowups = followups.filter((f) => new Date(f.due_at).getTime() < now);
  const awaitingReplyLeads = companies.filter((c) => c.status === 'reply_received');
  const readyToContactLeads = companies.filter((c) => c.status === 'ready_to_contact');

  // Weekly Outreach Performance Chart (last 6 weeks)
  const weeklyData = Array.from({ length: 6 }, (_, idx) => {
    const weekStart = new Date(now - (5 - idx) * 7 * 86_400_000);
    const weekEnd = new Date(weekStart.getTime() + 7 * 86_400_000);
    const label = `${weekStart.getMonth() + 1}/${weekStart.getDate()}`;
    const weekMsgs = convMessages.filter((m) => {
      const t = new Date(m.occurred_at).getTime();
      return t >= weekStart.getTime() && t < weekEnd.getTime();
    });
    const sent = weekMsgs.filter((m) => m.direction === 'outbound').length;
    const replies = weekMsgs.filter((m) => m.direction === 'inbound').length;
    const replyRate = sent > 0 ? Math.round((replies / sent) * 100) : 0;
    return { week: label, sent, replies, replyRate };
  });

  // Status Distribution Donut by Group
  const groupCounts = [
    { name: 'Prospecting', value: companies.filter((c) => STATUS_MAP[c.status]?.group === 'prospecting').length },
    { name: 'Outreach', value: companies.filter((c) => STATUS_MAP[c.status]?.group === 'outreach').length },
    { name: 'Follow-up', value: companies.filter((c) => STATUS_MAP[c.status]?.group === 'followup').length },
    { name: 'Engaged', value: companies.filter((c) => STATUS_MAP[c.status]?.group === 'engaged').length },
    { name: 'Closed', value: companies.filter((c) => STATUS_MAP[c.status]?.group === 'closed').length },
  ].filter((d) => d.value > 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <LayoutDashboard className="h-6 w-6 text-[var(--accent)]" />
            Dashboard
          </h1>
          <p className="text-sm text-[var(--muted)] mt-0.5">
            Live pipeline and acquisition metrics.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Select
            aria-label="Date range"
            value={range}
            onChange={(e) => setRange(e.target.value as RangeKey)}
            className="h-9 text-xs w-32"
          >
            <option value="7d">Last 7 days</option>
            <option value="30d">Last 30 days</option>
            <option value="90d">Last 90 days</option>
            <option value="all">All time</option>
          </Select>
          <Link to="/leads/new">
            <Button size="sm">
              <Plus className="h-4 w-4" /> Add Lead
            </Button>
          </Link>
        </div>
      </div>

      {/* Stat Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {statCards.map((card) => (
          <Link key={card.label} to={card.to}>
            <Card className="p-4 hover:border-[var(--accent)]/50 transition-colors h-full">
              <p className="text-xs text-[var(--muted)]">{card.label}</p>
              <p className="font-mono text-2xl font-bold mt-1">{card.value}</p>
              <p className="text-[11px] text-[var(--muted)] mt-1">{card.delta}</p>
            </Card>
          </Link>
        ))}
      </div>

      {/* Today Panel */}
      <Card className="border-[var(--accent)]/30">
        <CardHeader>
          <CardTitle className="text-sm flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-[var(--accent)]" />
            Today's Focus
          </CardTitle>
        </CardHeader>
        <CardContent className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          <div className="rounded-[12px] border border-[var(--border)] bg-[var(--bg)] p-3.5 space-y-2">
            <div className="flex items-center justify-between font-semibold">
              <span className="flex items-center gap-1.5 text-red-400">
                <AlertCircle className="h-3.5 w-3.5" /> Overdue Follow-ups
              </span>
              <span className="font-mono">{overdueFollowups.length}</span>
            </div>
            {overdueFollowups.slice(0, 3).map((f) => (
              <Link
                key={f.id}
                to="/followups"
                className="block text-[var(--muted)] hover:text-[var(--accent)] truncate"
              >
                • {f.company?.name}
              </Link>
            ))}
            {overdueFollowups.length === 0 && (
              <p className="text-[var(--muted)]">None overdue.</p>
            )}
          </div>

          <div className="rounded-[12px] border border-[var(--border)] bg-[var(--bg)] p-3.5 space-y-2">
            <div className="flex items-center justify-between font-semibold">
              <span className="flex items-center gap-1.5 text-[var(--accent)]">
                <MessageSquare className="h-3.5 w-3.5" /> Replies Awaiting You
              </span>
              <span className="font-mono">{awaitingReplyLeads.length}</span>
            </div>
            {awaitingReplyLeads.slice(0, 3).map((c) => (
              <Link
                key={c.id}
                to={`/leads/${c.id}?tab=conversations`}
                className="block text-[var(--muted)] hover:text-[var(--accent)] truncate"
              >
                • {c.name}
              </Link>
            ))}
            {awaitingReplyLeads.length === 0 && (
              <p className="text-[var(--muted)]">Inbox clear.</p>
            )}
          </div>

          <div className="rounded-[12px] border border-[var(--border)] bg-[var(--bg)] p-3.5 space-y-2">
            <div className="flex items-center justify-between font-semibold">
              <span>Ready to Contact</span>
              <span className="font-mono">{readyToContactLeads.length}</span>
            </div>
            {readyToContactLeads.slice(0, 3).map((c) => (
              <Link
                key={c.id}
                to={`/leads/${c.id}?tab=outreach`}
                className="block text-[var(--muted)] hover:text-[var(--accent)] truncate"
              >
                • {c.name}
              </Link>
            ))}
            {readyToContactLeads.length === 0 && (
              <p className="text-[var(--muted)]">No leads queued.</p>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="text-sm">Outreach Performance (6 Weeks)</CardTitle>
          </CardHeader>
          <CardContent className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={weeklyData}>
                <XAxis dataKey="week" stroke="#A1A1AA" fontSize={11} />
                <YAxis stroke="#A1A1AA" fontSize={11} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#111113',
                    borderColor: '#27272A',
                    borderRadius: '10px',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="sent" name="Sent" fill="#38BDF8" radius={[4, 4, 0, 0]} />
                <Bar dataKey="replies" name="Replies" fill="#C6F432" radius={[4, 4, 0, 0]} />
                <Line
                  type="monotone"
                  dataKey="replyRate"
                  name="Reply Rate %"
                  stroke="#F59E0B"
                  strokeWidth={2}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-sm">Lead Status Distribution</CardTitle>
          </CardHeader>
          <CardContent className="h-64 flex flex-col items-center justify-center">
            {groupCounts.length === 0 ? (
              <p className="text-xs text-[var(--muted)]">Add leads to see distribution.</p>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={groupCounts}
                    dataKey="value"
                    nameKey="name"
                    innerRadius={48}
                    outerRadius={76}
                    paddingAngle={3}
                  >
                    {groupCounts.map((_, idx) => (
                      <Cell key={idx} fill={DONUT_COLORS[idx % DONUT_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#111113',
                      borderColor: '#27272A',
                      borderRadius: '10px',
                      fontSize: '12px',
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Bottom Grid: Recent Leads, Upcoming Follow-ups, Recent Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle className="text-sm">Recent Leads</CardTitle>
            <Link to="/leads" className="text-xs text-[var(--accent)] hover:underline">
              View all
            </Link>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {companies.slice(0, 5).map((c) => (
              <Link
                key={c.id}
                to={`/leads/${c.id}`}
                className="flex items-center justify-between gap-2 text-xs hover:bg-[var(--elevated)]/50 p-1.5 rounded-lg"
              >
                <div className="min-w-0">
                  <p className="font-medium truncate">{c.name}</p>
                  <StatusBadge status={c.status} />
                </div>
                <ScoreRing score={c.lead_score} size={30} />
              </Link>
            ))}
            {companies.length === 0 && (
              <p className="text-xs text-[var(--muted)]">No leads yet.</p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle className="text-sm">Upcoming Follow-ups</CardTitle>
            <Link to="/followups" className="text-xs text-[var(--accent)] hover:underline">
              Open center
            </Link>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {followups.slice(0, 5).map((f) => (
              <div
                key={f.id}
                className="flex items-center justify-between gap-2 text-xs p-1.5 rounded-lg border border-[var(--border)] bg-[var(--bg)]"
              >
                <div className="min-w-0">
                  <p className="font-medium truncate">{f.company?.name}</p>
                  <p className="font-mono text-[11px] text-[var(--muted)]">
                    {formatDateOnly(f.due_at, profile?.timezone)}
                  </p>
                </div>
                <Link to="/followups">
                  <Button size="sm" variant="secondary">
                    Open <ArrowRight className="h-3 w-3" />
                  </Button>
                </Link>
              </div>
            ))}
            {followups.length === 0 && (
              <p className="text-xs text-[var(--muted)]">No upcoming follow-ups.</p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-sm">Lead Activity Overview</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {(data?.activities ?? []).slice(0, 5).map((a) => (
              <div key={a.id} className="text-xs border-b border-[var(--border)] last:border-0 pb-2">
                <div className="flex items-center justify-between">
                  <Link
                    to={`/leads/${a.company_id}`}
                    className="font-medium text-[var(--accent)] hover:underline"
                  >
                    {a.company?.name ?? 'Lead'}
                  </Link>
                  <span className="font-mono text-[10px] text-[var(--muted)]">
                    {formatDateTime(a.occurred_at, profile?.timezone)}
                  </span>
                </div>
                <p className="text-[var(--muted)] mt-0.5 truncate">{a.description}</p>
              </div>
            ))}
            {(data?.activities ?? []).length === 0 && (
              <p className="text-xs text-[var(--muted)]">No activity recorded yet.</p>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
