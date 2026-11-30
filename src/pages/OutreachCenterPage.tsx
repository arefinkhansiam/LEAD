import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Send, Copy, CheckCircle2, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import { invokeEdgeFunction, supabase } from '@/lib/supabase';
import { formatDateTime } from '@/lib/utils';
import type { Company, OutreachMessage } from '@/types/database';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { EmptyState } from '@/components/ui/EmptyState';
import { PageSkeleton } from '@/components/ui/Skeleton';
import { MarkAsSentModal } from '@/components/leads/MarkAsSentModal';

interface MessageWithCompany extends OutreachMessage {
  company: Company;
}

export function OutreachCenterPage() {
  const { user, profile } = useAuth();
  const [tab, setTab] = useState<'drafts' | 'ready' | 'sent'>('drafts');
  const [selectedReadyIds, setSelectedReadyIds] = useState<string[]>([]);
  const [bulkGenerating, setBulkGenerating] = useState(false);
  const [markSentTarget, setMarkSentTarget] = useState<MessageWithCompany | null>(null);

  const { data, isLoading, refetch } = useQuery({
    queryKey: ['outreach_center', user?.id],
    enabled: Boolean(user),
    queryFn: async () => {
      const [{ data: msgs }, { data: readyLeads }] = await Promise.all([
        supabase
          .from('outreach_messages')
          .select('*, company:companies(*)')
          .order('created_at', { ascending: false })
          .limit(100),
        supabase
          .from('companies')
          .select('*')
          .eq('status', 'ready_to_contact')
          .is('archived_at', null)
          .order('updated_at', { ascending: false }),
      ]);
      return {
        messages: ((msgs as MessageWithCompany[]) ?? []).filter((m) => m.company && !m.company.archived_at),
        readyLeads: (readyLeads as Company[]) ?? [],
      };
    },
  });

  if (isLoading) return <PageSkeleton />;

  const messages = data?.messages ?? [];
  const readyLeads = data?.readyLeads ?? [];
  const drafts = messages.filter((m) => m.status === 'draft');
  const sent = messages.filter((m) => m.status === 'sent');

  const handleBulkGenerate = async () => {
    if (selectedReadyIds.length === 0) return;
    setBulkGenerating(true);
    let ok = 0;
    for (const companyId of selectedReadyIds) {
      try {
        await invokeEdgeFunction('ai-analyze-company', { company_id: companyId });
        await invokeEdgeFunction('ai-generate-message', { company_id: companyId });
        ok++;
      } catch {
        // continue remaining
      }
    }
    setBulkGenerating(false);
    setSelectedReadyIds([]);
    toast.success(`Generated outreach drafts for ${ok} lead(s)`);
    setTab('drafts');
    refetch();
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
          <Send className="h-6 w-6 text-[var(--accent)]" />
          Outreach Center
        </h1>
        <p className="text-sm text-[var(--muted)] mt-1">
          Review drafts, copy to send, and mark messages as sent across all leads.
        </p>
      </div>

      <div className="flex flex-wrap gap-2 border-b border-[var(--border)] pb-3">
        {(
          [
            ['drafts', `Drafts (${drafts.length})`],
            ['ready', `Ready to Contact (${readyLeads.length})`],
            ['sent', `Sent (${sent.length})`],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`px-4 py-2 rounded-[10px] text-xs font-medium border cursor-pointer ${
              tab === key
                ? 'bg-[var(--accent)]/15 text-[var(--accent)] border-[var(--accent)]/40'
                : 'bg-[var(--surface)] text-[var(--muted)] border-[var(--border)]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'ready' ? (
        <div className="space-y-4">
          {selectedReadyIds.length > 0 && (
            <div className="flex items-center justify-between rounded-[12px] border border-[var(--accent)]/40 bg-[var(--accent)]/10 px-4 py-2.5">
              <span className="text-xs font-medium">{selectedReadyIds.length} selected</span>
              <Button size="sm" onClick={handleBulkGenerate} loading={bulkGenerating}>
                <Sparkles className="h-4 w-4" /> Bulk Generate Drafts
              </Button>
            </div>
          )}

          {readyLeads.length === 0 ? (
            <EmptyState
              icon={Send}
              title="No leads in Ready to Contact"
              description="Move leads to Ready to Contact to queue them for bulk outreach draft generation."
            />
          ) : (
            <Card className="divide-y divide-[var(--border)]">
              {readyLeads.map((lead) => (
                <div key={lead.id} className="p-4 flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <input
                      type="checkbox"
                      checked={selectedReadyIds.includes(lead.id)}
                      onChange={(e) =>
                        setSelectedReadyIds(
                          e.target.checked
                            ? [...selectedReadyIds, lead.id]
                            : selectedReadyIds.filter((id) => id !== lead.id)
                        )
                      }
                      className="accent-[var(--accent)]"
                    />
                    <div>
                      <Link to={`/leads/${lead.id}`} className="font-medium text-sm hover:text-[var(--accent)]">
                        {lead.name}
                      </Link>
                      <p className="text-xs text-[var(--muted)]">{lead.industry || lead.domain || '—'}</p>
                    </div>
                  </div>
                  <Link to={`/leads/${lead.id}?tab=outreach`}>
                    <Button size="sm" variant="secondary">
                      Open Outreach
                    </Button>
                  </Link>
                </div>
              ))}
            </Card>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {(tab === 'drafts' ? drafts : sent).length === 0 ? (
            <EmptyState
              icon={Send}
              title={tab === 'drafts' ? 'No pending drafts' : 'No sent messages yet'}
              description="Generate outreach inside any Lead Profile to see drafts here."
            />
          ) : (
            (tab === 'drafts' ? drafts : sent).map((m) => (
              <Card key={m.id} className="p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Link
                      to={`/leads/${m.company_id}?tab=outreach`}
                      className="font-semibold text-sm hover:text-[var(--accent)]"
                    >
                      {m.company.name}
                    </Link>
                    <Badge className="bg-[var(--bg)] border-[var(--border)] capitalize">
                      {m.channel}
                    </Badge>
                    <Badge className="bg-[var(--bg)] border-[var(--border)] text-[var(--muted)]">
                      {m.kind.replace('_', ' ')} • v{m.version}
                    </Badge>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-mono text-[var(--muted)]">
                      {formatDateTime(m.sent_at ?? m.created_at, profile?.timezone)}
                    </span>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        const text = m.subject ? `Subject: ${m.subject}\n\n${m.body}` : m.body;
                        navigator.clipboard.writeText(text);
                        toast.success('Copied');
                      }}
                    >
                      <Copy className="h-3.5 w-3.5" /> Copy
                    </Button>
                    {m.status === 'draft' && (
                      <Button size="sm" onClick={() => setMarkSentTarget(m)}>
                        <CheckCircle2 className="h-3.5 w-3.5" /> Mark as Sent
                      </Button>
                    )}
                  </div>
                </div>
                {m.subject && <p className="text-xs font-medium">Subject: {m.subject}</p>}
                <p className="text-xs text-[var(--muted)] line-clamp-3 whitespace-pre-wrap">{m.body}</p>
              </Card>
            ))
          )}
        </div>
      )}

      <MarkAsSentModal
        open={Boolean(markSentTarget)}
        onClose={() => setMarkSentTarget(null)}
        company={markSentTarget?.company as Company}
        message={markSentTarget}
        onSuccess={refetch}
      />
    </div>
  );
}
