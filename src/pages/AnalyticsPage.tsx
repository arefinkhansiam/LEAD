import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import Papa from 'papaparse';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
} from 'recharts';
import { BarChart3, Download } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabase';
import { CHANNELS, SENT_STATUSES } from '@/lib/constants';
import type { Company, ConversationMessage, OutreachMessage } from '@/types/database';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Select } from '@/components/ui/Input';
import { PageSkeleton } from '@/components/ui/Skeleton';

function exportChartCsv(filename: string, rows: Array<Record<string, unknown>>) {
  const csv = Papa.unparse(rows);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function AnalyticsPage() {
  const { user } = useAuth();
  const [range, setRange] = useState<'7d' | '30d' | '90d' | 'all'>('30d');

  const { data, isLoading } = useQuery({
    queryKey: ['analytics_data', user?.id],
    enabled: Boolean(user),
    queryFn: async () => {
      const [{ data: companies }, { data: messages }, { data: convMessages }] = await Promise.all([
        supabase.from('companies').select('*').is('archived_at', null),
        supabase.from('outreach_messages').select('*').eq('status', 'sent'),
        supabase.from('conversation_messages').select('*').order('occurred_at', { ascending: true }),
      ]);
      return {
        companies: (companies as Company[]) ?? [],
        messages: (messages as OutreachMessage[]) ?? [],
        convMessages: (convMessages as ConversationMessage[]) ?? [],
      };
    },
  });

  const cutoff = useMemo(() => {
    if (range === 'all') return 0;
    const days = range === '7d' ? 7 : range === '30d' ? 30 : 90;
    return Date.now() - days * 86_400_000;
  }, [range]);

  const companies = useMemo(
    () => (data?.companies ?? []).filter((c) => !cutoff || new Date(c.created_at).getTime() >= cutoff),
    [data?.companies, cutoff]
  );
  const messages = useMemo(
    () =>
      (data?.messages ?? []).filter(
        (m) => !cutoff || new Date(m.sent_at ?? m.created_at).getTime() >= cutoff
      ),
    [data?.messages, cutoff]
  );
  const convMessages = data?.convMessages ?? [];

  if (isLoading) return <PageSkeleton />;

  // 1. Funnel
  const funnelData = [
    { stage: 'New', count: companies.length },
    {
      stage: 'Contacted',
      count: companies.filter((c) => c.messages_sent_count > 0 || SENT_STATUSES.includes(c.status)).length,
    },
    { stage: 'Replied', count: companies.filter((c) => c.replies_received_count > 0).length },
    {
      stage: 'Interested',
      count: companies.filter((c) =>
        ['interested', 'negotiation', 'meeting_scheduled', 'converted_won'].includes(c.status)
      ).length,
    },
    {
      stage: 'Meeting',
      count: companies.filter((c) => ['meeting_scheduled', 'converted_won'].includes(c.status)).length,
    },
    { stage: 'Won', count: companies.filter((c) => c.status === 'converted_won').length },
  ];

  // 2. Reply rate by channel
  const channelData = CHANNELS.map((ch) => {
    const chLeads = companies.filter((c) => c.primary_channel === ch.value && c.messages_sent_count > 0);
    const replied = chLeads.filter((c) => c.replies_received_count > 0).length;
    return {
      channel: ch.label,
      sentLeads: chLeads.length,
      replied,
      replyRate: chLeads.length > 0 ? Math.round((replied / chLeads.length) * 100) : 0,
    };
  });

  // 3. Reply rate by industry
  const industryMap = new Map<string, { total: number; replied: number }>();
  for (const c of companies) {
    if (c.messages_sent_count === 0) continue;
    const ind = c.industry || 'Unspecified';
    const curr = industryMap.get(ind) ?? { total: 0, replied: 0 };
    curr.total += 1;
    if (c.replies_received_count > 0) curr.replied += 1;
    industryMap.set(ind, curr);
  }
  const industryData = Array.from(industryMap.entries()).map(([industry, v]) => ({
    industry,
    total: v.total,
    replyRate: Math.round((v.replied / v.total) * 100),
  }));

  // 4. Avg time to first reply & avg follow-ups before reply
  const replyTimesHours: number[] = [];
  const followupsBeforeReply: number[] = [];
  for (const c of companies) {
    if (c.replies_received_count === 0) continue;
    const cMsgs = convMessages.filter((m) => m.company_id === c.id);
    const firstOut = cMsgs.find((m) => m.direction === 'outbound');
    const firstIn = cMsgs.find((m) => m.direction === 'inbound');
    if (firstOut && firstIn) {
      const hrs =
        (new Date(firstIn.occurred_at).getTime() - new Date(firstOut.occurred_at).getTime()) /
        3_600_000;
      if (hrs >= 0) replyTimesHours.push(hrs);
    }
    followupsBeforeReply.push(c.followups_sent_count ?? 0);
  }
  const avgReplyHours = replyTimesHours.length
    ? Math.round(replyTimesHours.reduce((a, b) => a + b, 0) / replyTimesHours.length)
    : null;
  const avgFollowupsBeforeReply = followupsBeforeReply.length
    ? (followupsBeforeReply.reduce((a, b) => a + b, 0) / followupsBeforeReply.length).toFixed(1)
    : null;

  // 5. Score vs conversion
  const scoreBands = [
    { band: '0–39 (Low)', items: companies.filter((c) => (c.lead_score ?? -1) >= 0 && (c.lead_score ?? 0) < 40) },
    { band: '40–69 (Med)', items: companies.filter((c) => (c.lead_score ?? 0) >= 40 && (c.lead_score ?? 0) < 70) },
    { band: '70–100 (High)', items: companies.filter((c) => (c.lead_score ?? 0) >= 70) },
  ].map((b) => ({
    band: b.band,
    leads: b.items.length,
    won: b.items.filter((c) => c.status === 'converted_won').length,
    winRate: b.items.length > 0 ? Math.round((b.items.filter((c) => c.status === 'converted_won').length / b.items.length) * 100) : 0,
  }));

  // 6. Loss reasons
  const lossReasons = Object.entries(
    companies
      .filter((c) => c.lost_reason)
      .reduce<Record<string, number>>((acc, c) => {
        const r = c.lost_reason!;
        acc[r] = (acc[r] ?? 0) + 1;
        return acc;
      }, {})
  ).map(([reason, count]) => ({ reason, count }));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <BarChart3 className="h-6 w-6 text-[var(--accent)]" />
            Analytics
          </h1>
          <p className="text-sm text-[var(--muted)] mt-0.5">
            Real conversion metrics computed directly from your CRM records.
          </p>
        </div>
        <Select
          value={range}
          onChange={(e) => setRange(e.target.value as '7d' | '30d' | '90d' | 'all')}
          className="h-9 text-xs w-36"
        >
          <option value="7d">Last 7 days</option>
          <option value="30d">Last 30 days</option>
          <option value="90d">Last 90 days</option>
          <option value="all">All time</option>
        </Select>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card className="p-4">
          <p className="text-xs text-[var(--muted)]">Total Sent Messages</p>
          <p className="font-mono text-2xl font-bold mt-1">{messages.length}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-[var(--muted)]">Avg Time to First Reply</p>
          <p className="font-mono text-2xl font-bold mt-1">
            {avgReplyHours !== null ? `${avgReplyHours}h` : '—'}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-[var(--muted)]">Avg Follow-ups Before Reply</p>
          <p className="font-mono text-2xl font-bold mt-1">{avgFollowupsBeforeReply ?? '—'}</p>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Funnel */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle className="text-sm">Acquisition Funnel</CardTitle>
            <Button size="sm" variant="ghost" onClick={() => exportChartCsv('funnel.csv', funnelData)}>
              <Download className="h-3.5 w-3.5" /> CSV
            </Button>
          </CardHeader>
          <CardContent className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={funnelData}>
                <XAxis dataKey="stage" stroke="#A1A1AA" fontSize={11} />
                <YAxis stroke="#A1A1AA" fontSize={11} />
                <Tooltip contentStyle={{ backgroundColor: '#111113', borderColor: '#27272A' }} />
                <Bar dataKey="count" fill="#C6F432" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        {/* Reply rate by channel */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle className="text-sm">Reply Rate by Channel (%)</CardTitle>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => exportChartCsv('channel-reply-rate.csv', channelData)}
            >
              <Download className="h-3.5 w-3.5" /> CSV
            </Button>
          </CardHeader>
          <CardContent className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={channelData}>
                <XAxis dataKey="channel" stroke="#A1A1AA" fontSize={11} />
                <YAxis stroke="#A1A1AA" fontSize={11} />
                <Tooltip contentStyle={{ backgroundColor: '#111113', borderColor: '#27272A' }} />
                <Bar dataKey="replyRate" name="Reply Rate %" fill="#38BDF8" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        {/* Score vs Conversion */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle className="text-sm">Score Tier vs Win Rate (%)</CardTitle>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => exportChartCsv('score-vs-conversion.csv', scoreBands)}
            >
              <Download className="h-3.5 w-3.5" /> CSV
            </Button>
          </CardHeader>
          <CardContent className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={scoreBands}>
                <XAxis dataKey="band" stroke="#A1A1AA" fontSize={11} />
                <YAxis stroke="#A1A1AA" fontSize={11} />
                <Tooltip contentStyle={{ backgroundColor: '#111113', borderColor: '#27272A' }} />
                <Bar dataKey="winRate" name="Win Rate %" fill="#22C55E" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        {/* Industry & Loss Reasons */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle className="text-sm">Industry Reply Rates & Loss Reasons</CardTitle>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => exportChartCsv('industry-rates.csv', industryData)}
            >
              <Download className="h-3.5 w-3.5" /> CSV
            </Button>
          </CardHeader>
          <CardContent className="space-y-4 text-xs">
            <div>
              <p className="font-semibold text-[var(--muted)] mb-1.5">By Industry</p>
              {industryData.length === 0 ? (
                <p className="text-[var(--muted)]">No contacted leads yet.</p>
              ) : (
                <div className="space-y-1">
                  {industryData.slice(0, 5).map((ind) => (
                    <div key={ind.industry} className="flex justify-between">
                      <span>{ind.industry}</span>
                      <span className="font-mono">
                        {ind.replyRate}% ({ind.total} contacted)
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="pt-3 border-t border-[var(--border)]">
              <p className="font-semibold text-[var(--muted)] mb-1.5">Recorded Loss Reasons</p>
              {lossReasons.length === 0 ? (
                <p className="text-[var(--muted)]">No lost reasons recorded.</p>
              ) : (
                <div className="space-y-1">
                  {lossReasons.map((lr) => (
                    <div key={lr.reason} className="flex justify-between">
                      <span>{lr.reason}</span>
                      <span className="font-mono">{lr.count}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
