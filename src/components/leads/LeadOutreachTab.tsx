import { useState } from 'react';
import {
  Sparkles,
  RefreshCw,
  Copy,
  CheckCircle2,
  Edit3,
  Save,
  AlertTriangle,
} from 'lucide-react';
import { toast } from 'sonner';
import { CHANNELS } from '@/lib/constants';
import { invokeEdgeFunction, supabase } from '@/lib/supabase';
import { detectSpamPhrases, wordCount } from '@/lib/utils';
import { useAuth } from '@/contexts/AuthContext';
import type {
  AiAnalysis,
  Company,
  Contact,
  OutreachChannel,
  OutreachMessage,
} from '@/types/database';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Input, Label, Select, Textarea } from '@/components/ui/Input';
import { Badge } from '@/components/ui/Badge';
import { MarkAsSentModal } from './MarkAsSentModal';

export function LeadOutreachTab({
  company,
  contacts,
  analyses,
  messages,
  onRefresh,
}: {
  company: Company;
  contacts: Contact[];
  analyses: AiAnalysis[];
  messages: OutreachMessage[];
  onRefresh: () => void;
}) {
  const { user } = useAuth();
  const [channel, setChannel] = useState<OutreachChannel>(company.primary_channel ?? 'email');
  const [contactId, setContactId] = useState<string>(
    contacts.find((c) => c.is_primary)?.id ?? contacts[0]?.id ?? ''
  );
  const [objective, setObjective] = useState('Book a 15-minute intro call');
  const [generating, setGenerating] = useState(false);
  const [rewriting, setRewriting] = useState(false);

  const [editing, setEditing] = useState(false);
  const [editSubject, setEditSubject] = useState('');
  const [editBody, setEditBody] = useState('');
  const [markSentMsg, setMarkSentMsg] = useState<OutreachMessage | null>(null);
  const [selectedVersionId, setSelectedVersionId] = useState<string>('');

  const channelMessages = messages
    .filter((m) => m.channel === channel && m.kind === 'first_outreach')
    .sort((a, b) => b.version - a.version);

  const currentMsg =
    channelMessages.find((m) => m.id === selectedVersionId) ?? channelMessages[0] ?? null;

  const ensureAnalysisThenGenerate = async (regenerateSingleChannel = false) => {
    setGenerating(true);
    try {
      if (analyses.length === 0) {
        toast.info('Running AI analysis first...');
        await invokeEdgeFunction('ai-analyze-company', { company_id: company.id });
      }
      await invokeEdgeFunction('ai-generate-message', {
        company_id: company.id,
        contact_id: contactId || null,
        objective,
        ...(regenerateSingleChannel && currentMsg
          ? { channel, previous_body: currentMsg.body }
          : {}),
      });
      setSelectedVersionId('');
      toast.success(regenerateSingleChannel ? 'Regenerated new version' : 'Outreach drafts generated');
      onRefresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Generation failed');
    } finally {
      setGenerating(false);
    }
  };

  const handleRewrite = async (action: 'shorter' | 'friendlier' | 'more_professional') => {
    if (!currentMsg) return;
    setRewriting(true);
    try {
      await invokeEdgeFunction('ai-rewrite-message', {
        message_id: currentMsg.id,
        action,
      });
      setSelectedVersionId('');
      toast.success('Rewritten as new version');
      onRefresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Rewrite failed');
    } finally {
      setRewriting(false);
    }
  };

  const startEdit = () => {
    if (!currentMsg) return;
    setEditSubject(currentMsg.subject ?? '');
    setEditBody(currentMsg.body);
    setEditing(true);
  };

  const saveEditAsNewVersion = async () => {
    if (!user || !currentMsg) return;
    const nextVer = (channelMessages[0]?.version ?? currentMsg.version) + 1;
    const { error } = await supabase.from('outreach_messages').insert({
      user_id: user.id,
      company_id: company.id,
      contact_id: currentMsg.contact_id,
      channel,
      kind: currentMsg.kind,
      subject: channel === 'email' ? editSubject : null,
      body: editBody,
      version: nextVer,
      parent_message_id: currentMsg.id,
      is_selected: true,
      status: 'draft',
      generation_meta: currentMsg.generation_meta,
    });
    if (error) {
      toast.error(error.message);
      return;
    }
    setEditing(false);
    setSelectedVersionId('');
    toast.success(`Saved edit as v${nextVer}`);
    onRefresh();
  };

  const copyCurrent = () => {
    if (!currentMsg) return;
    const full =
      currentMsg.channel === 'email' && currentMsg.subject
        ? `Subject: ${currentMsg.subject}\n\n${currentMsg.body}`
        : currentMsg.body;
    navigator.clipboard.writeText(full);
    toast.success('Copied to clipboard');
  };

  const words = currentMsg ? wordCount(editing ? editBody : currentMsg.body) : 0;
  const spamHits = currentMsg ? detectSpamPhrases(editing ? editBody : currentMsg.body) : [];

  return (
    <div className="space-y-4">
      {/* Controls Bar */}
      <Card>
        <CardContent className="p-4 flex flex-wrap items-end gap-3">
          <div className="flex-1 min-w-[200px]">
            <Label htmlFor="out-obj">Outreach Objective</Label>
            <Input
              id="out-obj"
              value={objective}
              onChange={(e) => setObjective(e.target.value)}
              placeholder="e.g. Book a 15-min discovery call"
            />
          </div>
          {contacts.length > 0 && (
            <div className="w-56">
              <Label htmlFor="out-contact">Target Contact</Label>
              <Select
                id="out-contact"
                value={contactId}
                onChange={(e) => setContactId(e.target.value)}
              >
                {contacts.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.full_name} {c.job_title ? `(${c.job_title})` : ''}
                  </option>
                ))}
              </Select>
            </div>
          )}
          <Button onClick={() => ensureAnalysisThenGenerate(false)} loading={generating}>
            <Sparkles className="h-4 w-4" /> Generate All Channels
          </Button>
        </CardContent>
      </Card>

      {/* Channel Tabs */}
      <div className="flex flex-wrap gap-2">
        {CHANNELS.map((c) => {
          const hasDraft = messages.some((m) => m.channel === c.value && m.kind === 'first_outreach');
          return (
            <button
              key={c.value}
              type="button"
              onClick={() => {
                setChannel(c.value);
                setEditing(false);
                setSelectedVersionId('');
              }}
              className={`px-3.5 py-2 rounded-[10px] text-xs font-medium border transition-colors cursor-pointer ${
                channel === c.value
                  ? 'bg-[var(--accent)]/15 text-[var(--accent)] border-[var(--accent)]/40'
                  : 'bg-[var(--surface)] text-[var(--muted)] border-[var(--border)] hover:text-[var(--text)]'
              }`}
            >
              {c.label} {hasDraft ? '•' : ''}
            </button>
          );
        })}
      </div>

      {/* Draft Card */}
      {!currentMsg ? (
        <Card className="p-8 text-center space-y-3">
          <p className="text-sm text-[var(--muted)]">
            No {channel} draft generated yet. Click "Generate All Channels" above.
          </p>
          <Button size="sm" onClick={() => ensureAnalysisThenGenerate(false)} loading={generating}>
            <Sparkles className="h-4 w-4" /> Generate Message
          </Button>
        </Card>
      ) : (
        <Card>
          <CardHeader className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <CardTitle className="text-sm capitalize">{channel} Draft</CardTitle>
              <Badge
                className={
                  currentMsg.status === 'sent'
                    ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                    : 'bg-zinc-500/15 text-zinc-300 border-zinc-500/30'
                }
              >
                {currentMsg.status === 'sent' ? 'Sent' : 'Draft'}
              </Badge>
              {channelMessages.length > 1 && (
                <Select
                  value={currentMsg.id}
                  onChange={(e) => {
                    setSelectedVersionId(e.target.value);
                    setEditing(false);
                  }}
                  className="h-7 text-xs w-28"
                >
                  {channelMessages.map((m) => (
                    <option key={m.id} value={m.id}>
                      v{m.version} {m.status === 'sent' ? '(Sent)' : ''}
                    </option>
                  ))}
                </Select>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <Button
                size="sm"
                variant="secondary"
                onClick={() => ensureAnalysisThenGenerate(true)}
                loading={generating}
              >
                <RefreshCw className="h-3.5 w-3.5" /> Regenerate
              </Button>
              <Button size="sm" variant="secondary" onClick={copyCurrent}>
                <Copy className="h-3.5 w-3.5" /> Copy
              </Button>
              <Button size="sm" variant="secondary" onClick={startEdit} disabled={editing}>
                <Edit3 className="h-3.5 w-3.5" /> Edit
              </Button>
              <Button size="sm" onClick={() => setMarkSentMsg(currentMsg)}>
                <CheckCircle2 className="h-3.5 w-3.5" /> Mark as Sent
              </Button>
            </div>
          </CardHeader>

          <CardContent className="space-y-4">
            {editing ? (
              <div className="space-y-3">
                {channel === 'email' && (
                  <div>
                    <Label>Subject</Label>
                    <Input value={editSubject} onChange={(e) => setEditSubject(e.target.value)} />
                  </div>
                )}
                <div>
                  <Label>Message Body</Label>
                  <Textarea
                    value={editBody}
                    onChange={(e) => setEditBody(e.target.value)}
                    className="min-h-[180px]"
                  />
                </div>
                <div className="flex justify-end gap-2">
                  <Button variant="ghost" size="sm" onClick={() => setEditing(false)}>
                    Cancel
                  </Button>
                  <Button size="sm" onClick={saveEditAsNewVersion}>
                    <Save className="h-3.5 w-3.5" /> Save as New Version
                  </Button>
                </div>
              </div>
            ) : (
              <>
                {channel === 'email' && currentMsg.subject && (
                  <div className="space-y-1.5">
                    <div className="rounded-[10px] border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2 text-sm">
                      <span className="text-xs text-[var(--muted)] mr-2">Subject:</span>
                      <span className="font-medium">{currentMsg.subject}</span>
                    </div>
                    {currentMsg.generation_meta?.alt_subjects && (
                      <div className="flex flex-wrap gap-1.5 text-xs text-[var(--muted)]">
                        <span>Alternates:</span>
                        {currentMsg.generation_meta.alt_subjects.map((alt, i) => (
                          <span
                            key={i}
                            className="px-2 py-0.5 rounded bg-[var(--elevated)] border border-[var(--border)]"
                          >
                            {alt}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                <div className="rounded-[12px] border border-[var(--border)] bg-[var(--bg)] p-4 text-sm whitespace-pre-wrap leading-relaxed">
                  {currentMsg.body}
                </div>

                {channel === 'linkedin' && currentMsg.generation_meta?.connection_note && (
                  <div className="rounded-[10px] border border-[var(--border)] bg-[var(--bg)] p-3 text-xs">
                    <span className="text-[var(--muted)] font-medium block mb-1">
                      Connection Request Note (≤280 chars):
                    </span>
                    {currentMsg.generation_meta.connection_note}
                  </div>
                )}
              </>
            )}

            {/* Rewrite + Live Metrics */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[var(--border)]">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs text-[var(--muted)] mr-1">Rewrite:</span>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={rewriting}
                  onClick={() => handleRewrite('shorter')}
                >
                  Make Shorter
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={rewriting}
                  onClick={() => handleRewrite('more_professional')}
                >
                  More Professional
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={rewriting}
                  onClick={() => handleRewrite('friendlier')}
                >
                  More Friendly
                </Button>
              </div>
              <div className="flex items-center gap-3 text-xs font-mono text-[var(--muted)]">
                <span>{words} words</span>
                {spamHits.length > 0 && (
                  <span className="text-amber-400 flex items-center gap-1 font-sans">
                    <AlertTriangle className="h-3.5 w-3.5" /> Spam/filler phrase: {spamHits.join(', ')}
                  </span>
                )}
              </div>
            </div>

            {currentMsg.generation_meta?.personalization_notes &&
              currentMsg.generation_meta.personalization_notes.length > 0 && (
                <div className="text-xs text-[var(--muted)] bg-[var(--bg)] border border-[var(--border)] rounded-[10px] p-3">
                  <span className="font-medium text-[var(--text)]">Verified facts used: </span>
                  {currentMsg.generation_meta.personalization_notes.join(' • ')}
                </div>
              )}
          </CardContent>
        </Card>
      )}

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
