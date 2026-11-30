import { useEffect, useState } from 'react';
import {
  MessageSquare,
  Sparkles,
  RefreshCw,
  Copy,
  CheckCircle2,
  Edit3,
  Save,
  Send,
} from 'lucide-react';
import { toast } from 'sonner';
import { CHANNELS, STATUS_MAP } from '@/lib/constants';
import { invokeEdgeFunction, supabase } from '@/lib/supabase';
import { formatDateTime } from '@/lib/utils';
import { useAuth } from '@/contexts/AuthContext';
import type {
  Company,
  Conversation,
  ConversationMessage,
  Followup,
  LeadStatus,
  OutreachChannel,
  OutreachMessage,
  ReplyAnalysis,
} from '@/types/database';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Input, Label, Select, Textarea } from '@/components/ui/Input';
import { Badge, StatusBadge } from '@/components/ui/Badge';
import { ConfirmDialog } from '@/components/ui/Modal';
import { MarkAsSentModal } from './MarkAsSentModal';

export function LeadConversationsTab({
  company,
  conversations,
  convMessages,
  replyDrafts,
  pendingFollowups,
  onRefresh,
}: {
  company: Company;
  conversations: Conversation[];
  convMessages: ConversationMessage[];
  replyDrafts: OutreachMessage[];
  pendingFollowups: Followup[];
  onRefresh: () => void;
}) {
  const { user, profile } = useAuth();
  const [replyText, setReplyText] = useState('');
  const [replyChannel, setReplyChannel] = useState<OutreachChannel>(
    company.primary_channel ?? conversations[0]?.channel ?? 'email'
  );
  const [replyAt, setReplyAt] = useState(() => new Date().toISOString().slice(0, 16));
  const [processing, setProcessing] = useState(false);

  const [latestAnalysis, setLatestAnalysis] = useState<ReplyAnalysis | null>(null);
  const [cancelFollowupsOpen, setCancelFollowupsOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [editBody, setEditBody] = useState('');
  const [markSentMsg, setMarkSentMsg] = useState<OutreachMessage | null>(null);

  const activeConv =
    conversations.find((c) => c.channel === replyChannel) ?? conversations[0] ?? null;

  const latestReplyDraft = replyDrafts
    .filter((m) => m.kind === 'reply')
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())[0] ?? null;

  useEffect(() => {
    const lastInbound = [...convMessages]
      .reverse()
      .find((m) => m.direction === 'inbound' && m.analysis);
    if (lastInbound?.analysis) {
      setLatestAnalysis(lastInbound.analysis);
    }
  }, [convMessages]);

  const handlePasteReply = async () => {
    if (!user) return;
    if (!replyText.trim()) {
      toast.error('Paste the client reply first.');
      return;
    }

    setProcessing(true);
    try {
      let conv = conversations.find((c) => c.channel === replyChannel);
      if (!conv) {
        const { data: newConv, error: cErr } = await supabase
          .from('conversations')
          .insert({
            user_id: user.id,
            company_id: company.id,
            channel: replyChannel,
            status: 'active',
          })
          .select()
          .single();
        if (cErr) throw cErr;
        conv = newConv as Conversation;
      }

      const occurredIso = new Date(replyAt).toISOString();
      const { data: savedMsg, error: mErr } = await supabase
        .from('conversation_messages')
        .insert({
          user_id: user.id,
          conversation_id: conv.id,
          company_id: company.id,
          direction: 'inbound',
          body: replyText.trim(),
          occurred_at: occurredIso,
          source: 'pasted_reply',
        })
        .select()
        .single();

      if (mErr) throw mErr;

      const furtherAlong: LeadStatus[] = [
        'interested',
        'negotiation',
        'meeting_scheduled',
        'converted_won',
      ];
      const nextStatus = furtherAlong.includes(company.status)
        ? company.status
        : 'reply_received';

      await supabase
        .from('companies')
        .update({
          replies_received_count: (company.replies_received_count ?? 0) + 1,
          status: nextStatus,
        })
        .eq('id', company.id);

      await supabase.from('activities').insert({
        user_id: user.id,
        company_id: company.id,
        type: 'reply_received',
        description: `Client reply received via ${replyChannel}`,
        metadata: { conversation_id: conv.id, message_id: savedMsg.id },
        occurred_at: occurredIso,
      });

      if (pendingFollowups.length > 0) {
        setCancelFollowupsOpen(true);
      }

      setReplyText('');
      toast.info('Reply saved. Analyzing full conversation...');

      const analysisRes = await invokeEdgeFunction<
        { conversation_id: string; message_id: string },
        { analysis: ReplyAnalysis }
      >('ai-analyze-reply', {
        conversation_id: conv.id,
        message_id: savedMsg.id,
      });

      setLatestAnalysis(analysisRes.analysis);

      await invokeEdgeFunction('ai-generate-reply', {
        conversation_id: conv.id,
      });

      toast.success('Reply analyzed and suggested response drafted');
      onRefresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to process reply');
    } finally {
      setProcessing(false);
    }
  };

  const handleCancelPendingFollowups = async () => {
    await supabase
      .from('followups')
      .update({ status: 'skipped' })
      .eq('company_id', company.id)
      .eq('status', 'scheduled');
    setCancelFollowupsOpen(false);
    toast.success('Pending follow-ups skipped');
    onRefresh();
  };

  const handleApplySuggestedStatus = async (status: LeadStatus) => {
    if (!user) return;
    await supabase.from('companies').update({ status }).eq('id', company.id);
    await supabase.from('activities').insert({
      user_id: user.id,
      company_id: company.id,
      type: 'status_changed',
      description: `Status updated to ${STATUS_MAP[status]?.label ?? status} (from AI suggestion)`,
      metadata: { from: company.status, to: status },
    });
    toast.success(`Status updated to ${STATUS_MAP[status]?.label ?? status}`);
    onRefresh();
  };

  const handleRegenerateReply = async () => {
    if (!activeConv) return;
    setProcessing(true);
    try {
      await invokeEdgeFunction('ai-generate-reply', {
        conversation_id: activeConv.id,
        previous_draft: latestReplyDraft?.body,
      });
      toast.success('New reply draft generated');
      onRefresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to regenerate');
    } finally {
      setProcessing(false);
    }
  };

  const handleRewriteReply = async (action: 'shorter' | 'more_professional') => {
    if (!latestReplyDraft) return;
    setProcessing(true);
    try {
      await invokeEdgeFunction('ai-rewrite-message', {
        message_id: latestReplyDraft.id,
        action,
      });
      toast.success('Reply rewritten');
      onRefresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Rewrite failed');
    } finally {
      setProcessing(false);
    }
  };

  const saveReplyEdit = async () => {
    if (!user || !latestReplyDraft) return;
    await supabase.from('outreach_messages').insert({
      user_id: user.id,
      company_id: company.id,
      contact_id: latestReplyDraft.contact_id,
      channel: latestReplyDraft.channel,
      kind: 'reply',
      subject: latestReplyDraft.subject,
      body: editBody,
      version: latestReplyDraft.version + 1,
      parent_message_id: latestReplyDraft.id,
      is_selected: true,
      status: 'draft',
    });
    setEditing(false);
    toast.success('Saved edited reply');
    onRefresh();
  };

  return (
    <div className="space-y-6">
      {/* Chat Timeline */}
      <Card>
        <CardHeader>
          <CardTitle className="text-sm flex items-center gap-2">
            <MessageSquare className="h-4 w-4 text-[var(--accent)]" />
            Conversation Thread
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 max-h-[420px] overflow-y-auto">
          {convMessages.length === 0 ? (
            <p className="text-xs text-[var(--muted)] text-center py-6">
              No messages in this thread yet. Mark an outreach message as sent or paste a client reply below.
            </p>
          ) : (
            convMessages.map((m) => {
              const isOut = m.direction === 'outbound';
              return (
                <div key={m.id} className={`flex ${isOut ? 'justify-end' : 'justify-start'}`}>
                  <div
                    className={`max-w-[82%] rounded-[14px] px-4 py-3 text-sm space-y-1.5 border ${
                      isOut
                        ? 'bg-[var(--accent)]/10 border-[var(--accent)]/30 text-[var(--text)]'
                        : 'bg-[var(--bg)] border-[var(--border)] text-[var(--text)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-4 text-[11px] text-[var(--muted)]">
                      <span className="font-medium">{isOut ? 'You' : company.name}</span>
                      <span className="font-mono">{formatDateTime(m.occurred_at, profile?.timezone)}</span>
                    </div>
                    <p className="whitespace-pre-wrap leading-relaxed text-xs sm:text-sm">{m.body}</p>
                  </div>
                </div>
              );
            })
          )}
        </CardContent>
      </Card>

      {/* Paste Client Reply */}
      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Paste Client Reply</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <Label>Channel</Label>
              <Select
                value={replyChannel}
                onChange={(e) => setReplyChannel(e.target.value as OutreachChannel)}
              >
                {CHANNELS.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label>Reply Received At</Label>
              <Input
                type="datetime-local"
                value={replyAt}
                onChange={(e) => setReplyAt(e.target.value)}
              />
            </div>
          </div>
          <Textarea
            value={replyText}
            onChange={(e) => setReplyText(e.target.value)}
            placeholder="Paste the exact reply from the client here..."
            className="min-h-[110px]"
          />
          <div className="flex justify-end">
            <Button onClick={handlePasteReply} loading={processing}>
              <Sparkles className="h-4 w-4" /> Save Reply & Analyze with AI
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Latest Reply Analysis Card */}
      {latestAnalysis && (
        <Card className="border-[var(--accent)]/30">
          <CardHeader className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="text-sm flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-[var(--accent)]" />
              AI Reply Analysis
            </CardTitle>
            <div className="flex items-center gap-2">
              <Badge className="bg-[var(--elevated)] border-[var(--border)] capitalize">
                Interest: {latestAnalysis.interest_level}
              </Badge>
              <Badge className="bg-[var(--elevated)] border-[var(--border)]">
                Intent: {latestAnalysis.intent.replace('_', ' ')}
              </Badge>
              <Badge className="bg-[var(--elevated)] border-[var(--border)] capitalize">
                {latestAnalysis.sentiment}
              </Badge>
            </div>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            <p className="text-sm">{latestAnalysis.meaning}</p>
            {latestAnalysis.questions.length > 0 && (
              <div>
                <span className="font-semibold text-[var(--muted)]">Questions to answer:</span>
                <ul className="mt-1 space-y-0.5">
                  {latestAnalysis.questions.map((q, i) => (
                    <li key={i}>• {q}</li>
                  ))}
                </ul>
              </div>
            )}
            {latestAnalysis.objections.length > 0 && (
              <div>
                <span className="font-semibold text-amber-400">Objections:</span>
                <ul className="mt-1 space-y-0.5">
                  {latestAnalysis.objections.map((o, i) => (
                    <li key={i}>• {o}</li>
                  ))}
                </ul>
              </div>
            )}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[var(--border)]">
              <div>
                <span className="text-[var(--muted)]">Best next step: </span>
                <span className="font-medium">{latestAnalysis.best_next_step}</span>
              </div>
              {latestAnalysis.suggested_status !== company.status && (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => handleApplySuggestedStatus(latestAnalysis.suggested_status)}
                >
                  Apply suggested status: <StatusBadge status={latestAnalysis.suggested_status} />
                </Button>
              )}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Suggested Reply Draft */}
      {latestReplyDraft && (
        <Card>
          <CardHeader className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="text-sm flex items-center gap-2">
              <Send className="h-4 w-4 text-[var(--accent)]" />
              Suggested Reply (v{latestReplyDraft.version})
            </CardTitle>
            <div className="flex flex-wrap items-center gap-1.5">
              <Button size="sm" variant="secondary" onClick={handleRegenerateReply} loading={processing}>
                <RefreshCw className="h-3.5 w-3.5" /> Regenerate
              </Button>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  setEditBody(latestReplyDraft.body);
                  setEditing(true);
                }}
              >
                <Edit3 className="h-3.5 w-3.5" /> Edit
              </Button>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  navigator.clipboard.writeText(latestReplyDraft.body);
                  toast.success('Reply copied');
                }}
              >
                <Copy className="h-3.5 w-3.5" /> Copy
              </Button>
              <Button size="sm" onClick={() => setMarkSentMsg(latestReplyDraft)}>
                <CheckCircle2 className="h-3.5 w-3.5" /> Mark as Sent
              </Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            {editing ? (
              <div className="space-y-2">
                <Textarea
                  value={editBody}
                  onChange={(e) => setEditBody(e.target.value)}
                  className="min-h-[140px]"
                />
                <div className="flex justify-end gap-2">
                  <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>
                    Cancel
                  </Button>
                  <Button size="sm" onClick={saveReplyEdit}>
                    <Save className="h-3.5 w-3.5" /> Save
                  </Button>
                </div>
              </div>
            ) : (
              <div className="rounded-[12px] border border-[var(--border)] bg-[var(--bg)] p-4 text-sm whitespace-pre-wrap">
                {latestReplyDraft.body}
              </div>
            )}
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant="ghost"
                disabled={processing}
                onClick={() => handleRewriteReply('shorter')}
              >
                Make Shorter
              </Button>
              <Button
                size="sm"
                variant="ghost"
                disabled={processing}
                onClick={() => handleRewriteReply('more_professional')}
              >
                Make More Professional
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      <ConfirmDialog
        open={cancelFollowupsOpen}
        onClose={() => setCancelFollowupsOpen(false)}
        onConfirm={handleCancelPendingFollowups}
        title="Cancel scheduled follow-ups?"
        description={`This lead has ${pendingFollowups.length} scheduled follow-up(s). Since they replied, do you want to skip those pending follow-ups?`}
        confirmLabel="Skip Pending Follow-ups"
      />

      <MarkAsSentModal
        open={Boolean(markSentMsg)}
        onClose={() => setMarkSentMsg(null)}
        company={company}
        message={markSentMsg}
        onSuccess={onRefresh}
      />
    </div>
  );
}
