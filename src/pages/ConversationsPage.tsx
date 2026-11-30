import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { MessageSquare, ArrowRight } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabase';
import { CHANNELS } from '@/lib/constants';
import { formatDateTime } from '@/lib/utils';
import type { Company, Conversation, ConversationMessage, OutreachChannel } from '@/types/database';
import { Card } from '@/components/ui/Card';
import { Badge, StatusBadge } from '@/components/ui/Badge';
import { Select } from '@/components/ui/Input';
import { EmptyState } from '@/components/ui/EmptyState';
import { PageSkeleton } from '@/components/ui/Skeleton';

interface ConvRow extends Conversation {
  company: Company;
  conversation_messages: ConversationMessage[];
}

export function ConversationsPage() {
  const { user, profile } = useAuth();
  const [filter, setFilter] = useState<'all' | 'awaiting_me' | 'awaiting_client'>('all');
  const [channelFilter, setChannelFilter] = useState<OutreachChannel | ''>('');
  const [interestFilter, setInterestFilter] = useState('');

  const { data: conversations = [], isLoading } = useQuery({
    queryKey: ['conversations_inbox', user?.id],
    enabled: Boolean(user),
    queryFn: async () => {
      const { data } = await supabase
        .from('conversations')
        .select('*, company:companies(*), conversation_messages(*)')
        .order('updated_at', { ascending: false });
      return ((data as ConvRow[]) ?? []).filter((c) => c.company && !c.company.archived_at);
    },
  });

  if (isLoading) return <PageSkeleton />;

  const enriched = conversations.map((c) => {
    const sorted = [...(c.conversation_messages ?? [])].sort(
      (a, b) => new Date(a.occurred_at).getTime() - new Date(b.occurred_at).getTime()
    );
    const lastMsg = sorted[sorted.length - 1];
    const lastInbound = [...sorted].reverse().find((m) => m.direction === 'inbound');
    return {
      ...c,
      lastMsg,
      awaitingMe: lastMsg?.direction === 'inbound',
      interest: lastInbound?.analysis?.interest_level ?? null,
    };
  });

  const filtered = enriched.filter((c) => {
    if (filter === 'awaiting_me' && !c.awaitingMe) return false;
    if (filter === 'awaiting_client' && c.awaitingMe) return false;
    if (channelFilter && c.channel !== channelFilter) return false;
    if (interestFilter && c.interest !== interestFilter) return false;
    return true;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <MessageSquare className="h-6 w-6 text-[var(--accent)]" />
            Conversations
          </h1>
          <p className="text-sm text-[var(--muted)] mt-1">
            All active client threads sorted by latest activity.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Select
            value={filter}
            onChange={(e) => setFilter(e.target.value as 'all' | 'awaiting_me' | 'awaiting_client')}
            className="h-9 text-xs w-44"
          >
            <option value="all">All Threads</option>
            <option value="awaiting_me">Awaiting My Reply</option>
            <option value="awaiting_client">Awaiting Client</option>
          </Select>
          <Select
            value={channelFilter}
            onChange={(e) => setChannelFilter(e.target.value as OutreachChannel | '')}
            className="h-9 text-xs w-36"
          >
            <option value="">All Channels</option>
            {CHANNELS.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </Select>
          <Select
            value={interestFilter}
            onChange={(e) => setInterestFilter(e.target.value)}
            className="h-9 text-xs w-36"
          >
            <option value="">Any Interest</option>
            <option value="high">High Interest</option>
            <option value="medium">Medium Interest</option>
            <option value="low">Low Interest</option>
          </Select>
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={MessageSquare}
          title="No conversations yet"
          description="Conversations appear automatically when you mark an outreach message as sent or paste a client reply."
        />
      ) : (
        <Card className="divide-y divide-[var(--border)]">
          {filtered.map((c) => (
            <Link
              key={c.id}
              to={`/leads/${c.company_id}?tab=conversations`}
              className="p-4 flex flex-wrap items-center justify-between gap-4 hover:bg-[var(--elevated)]/40 transition-colors block"
            >
              <div className="space-y-1 min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-sm">{c.company.name}</span>
                  <StatusBadge status={c.company.status} />
                  <Badge className="bg-[var(--bg)] border-[var(--border)] capitalize">
                    {c.channel}
                  </Badge>
                  {c.awaitingMe && (
                    <Badge className="bg-[var(--accent)]/15 text-[var(--accent)] border-[var(--accent)]/40">
                      Awaiting your reply
                    </Badge>
                  )}
                  {c.interest && (
                    <Badge className="bg-[var(--elevated)] border-[var(--border)] capitalize">
                      {c.interest} interest
                    </Badge>
                  )}
                </div>
                <p className="text-xs text-[var(--muted)] truncate">
                  {c.lastMsg
                    ? `${c.lastMsg.direction === 'outbound' ? 'You: ' : 'Client: '}${c.lastMsg.body}`
                    : 'No messages yet'}
                </p>
              </div>
              <div className="flex items-center gap-3 text-xs text-[var(--muted)] font-mono">
                <span>
                  {formatDateTime(c.lastMsg?.occurred_at ?? c.updated_at, profile?.timezone)}
                </span>
                <ArrowRight className="h-4 w-4" />
              </div>
            </Link>
          ))}
        </Card>
      )}
    </div>
  );
}
