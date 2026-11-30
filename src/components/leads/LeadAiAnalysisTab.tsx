import { useState } from 'react';
import { Sparkles, Copy, Send, ChevronDown, ChevronRight, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { invokeEdgeFunction } from '@/lib/supabase';
import type { AiAnalysis, ClaimItem } from '@/types/database';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Badge, ScoreRing } from '@/components/ui/Badge';
import { Select } from '@/components/ui/Input';
import { EmptyState } from '@/components/ui/EmptyState';

function ClaimsList({ verified, assumptions }: { verified?: ClaimItem[]; assumptions?: ClaimItem[] }) {
  if (!verified?.length && !assumptions?.length) return null;
  return (
    <div className="space-y-2 pt-3 border-t border-[var(--border)]">
      {verified?.map((v, i) => (
        <div key={`v-${i}`} className="flex items-start gap-2 text-xs">
          <Badge className="bg-emerald-500/15 text-emerald-400 border-emerald-500/30 shrink-0 text-[10px] px-1.5 py-0">
            Verified
          </Badge>
          <span>
            {v.statement}{' '}
            {v.source_field && (
              <span className="font-mono text-[10px] text-[var(--muted)]">({v.source_field})</span>
            )}
          </span>
        </div>
      ))}
      {assumptions?.map((a, i) => (
        <div key={`a-${i}`} className="flex items-start gap-2 text-xs">
          <Badge className="bg-amber-500/15 text-amber-400 border-amber-500/30 shrink-0 text-[10px] px-1.5 py-0">
            Assumption
          </Badge>
          <span>
            {a.statement}
            {a.rationale && <span className="text-[var(--muted)]"> — {a.rationale}</span>}
          </span>
        </div>
      ))}
    </div>
  );
}

export function LeadAiAnalysisTab({
  companyId,
  analyses,
  onAnalysisCreated,
  onUseInOutreach,
}: {
  companyId: string;
  analyses: AiAnalysis[];
  onAnalysisCreated: () => void;
  onUseInOutreach: () => void;
}) {
  const [running, setRunning] = useState(false);
  const [selectedId, setSelectedId] = useState<string>('');
  const [openSections, setOpenSections] = useState<Record<string, boolean>>({
    overview: true,
    marketing: true,
    opportunities: true,
    decision_maker: true,
    outreach_strategy: true,
  });

  const current = analyses.find((a) => a.id === selectedId) ?? analyses[0] ?? null;

  const handleRun = async () => {
    setRunning(true);
    try {
      await invokeEdgeFunction('ai-analyze-company', { company_id: companyId });
      toast.success('AI Analysis completed');
      onAnalysisCreated();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Analysis failed');
    } finally {
      setRunning(false);
    }
  };

  const handleCopyReport = () => {
    if (!current) return;
    const text = [
      `AI Analysis v${current.version} — Score: ${current.score}/100`,
      `\nA. Overview:\n${current.overview.summary}`,
      `\nB. Marketing:\n${current.marketing.promotion_channels}`,
      `\nC. Strongest Opportunity:\n${current.opportunities.strongest_collaboration}`,
      `\nD. Decision Maker:\n${current.decision_maker.best_role} via ${current.decision_maker.best_channel}`,
      `\nE. Outreach Angle:\n${current.outreach_strategy.angle}\nCTA: ${current.outreach_strategy.recommended_cta}`,
    ].join('\n');
    navigator.clipboard.writeText(text);
    toast.success('Analysis report copied');
  };

  const toggle = (key: string) => setOpenSections((p) => ({ ...p, [key]: !p[key] }));

  if (!current) {
    return (
      <EmptyState
        icon={Sparkles}
        title="No AI Analysis Yet"
        description="Analyze this company against your Business Profile to uncover opportunities, decision makers, and a weighted fit score."
        action={
          <Button onClick={handleRun} loading={running}>
            <Sparkles className="h-4 w-4" /> Run AI Analysis
          </Button>
        }
      />
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <ScoreRing score={current.score} size={46} />
          <div>
            <p className="text-sm font-semibold">Analysis v{current.version}</p>
            <p className="text-xs text-[var(--muted)]">
              {new Date(current.created_at).toLocaleString()} • {current.model ?? 'gpt-4o'}
            </p>
          </div>
          {analyses.length > 1 && (
            <Select
              value={current.id}
              onChange={(e) => setSelectedId(e.target.value)}
              className="h-8 text-xs w-36"
            >
              {analyses.map((a) => (
                <option key={a.id} value={a.id}>
                  v{a.version} (Score {a.score})
                </option>
              ))}
            </Select>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" size="sm" onClick={handleCopyReport}>
            <Copy className="h-3.5 w-3.5" /> Copy Report
          </Button>
          <Button variant="secondary" size="sm" onClick={handleRun} loading={running}>
            <RefreshCw className="h-3.5 w-3.5" /> Re-run Analysis
          </Button>
          <Button size="sm" onClick={onUseInOutreach}>
            <Send className="h-3.5 w-3.5" /> Use in Outreach
          </Button>
        </div>
      </div>

      {/* Section A: Overview */}
      <Card>
        <CardHeader
          className="cursor-pointer flex flex-row items-center justify-between"
          onClick={() => toggle('overview')}
        >
          <CardTitle className="text-sm">A. Overview</CardTitle>
          {openSections.overview ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
        </CardHeader>
        {openSections.overview && (
          <CardContent className="space-y-3 text-sm">
            <p>{current.overview.summary}</p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div className="rounded-lg bg-[var(--bg)] p-2.5 border border-[var(--border)]">
                <span className="text-[var(--muted)] block">Industry</span>
                <span className="font-medium">{current.overview.industry}</span>
              </div>
              <div className="rounded-lg bg-[var(--bg)] p-2.5 border border-[var(--border)]">
                <span className="text-[var(--muted)] block">Business Model</span>
                <span className="font-medium">{current.overview.business_model}</span>
              </div>
              <div className="rounded-lg bg-[var(--bg)] p-2.5 border border-[var(--border)]">
                <span className="text-[var(--muted)] block">Target Customers</span>
                <span className="font-medium">{current.overview.target_customers}</span>
              </div>
            </div>
            <ClaimsList verified={current.overview.verified} assumptions={current.overview.assumptions} />
          </CardContent>
        )}
      </Card>

      {/* Section B: Marketing */}
      <Card>
        <CardHeader
          className="cursor-pointer flex flex-row items-center justify-between"
          onClick={() => toggle('marketing')}
        >
          <CardTitle className="text-sm">B. Marketing Signals</CardTitle>
          {openSections.marketing ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
        </CardHeader>
        {openSections.marketing && (
          <CardContent className="space-y-3 text-sm">
            <p>{current.marketing.promotion_channels}</p>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs">
              {(
                [
                  ['Influencer', current.marketing.influencer],
                  ['Affiliate', current.marketing.affiliate],
                  ['Creator', current.marketing.creator_campaigns],
                  ['Podcast', current.marketing.podcast],
                  ['Short-form', current.marketing.short_form_video],
                ] as const
              ).map(([label, item]) => (
                <div key={label} className="rounded-lg bg-[var(--bg)] p-2.5 border border-[var(--border)]">
                  <span className="text-[var(--muted)] block">{label}</span>
                  <span className="font-semibold uppercase">{item?.status ?? 'unknown'}</span>
                  <p className="text-[11px] text-[var(--muted)] mt-1">{item?.evidence}</p>
                </div>
              ))}
            </div>
            <ClaimsList verified={current.marketing.verified} assumptions={current.marketing.assumptions} />
          </CardContent>
        )}
      </Card>

      {/* Section C: Opportunities */}
      <Card>
        <CardHeader
          className="cursor-pointer flex flex-row items-center justify-between"
          onClick={() => toggle('opportunities')}
        >
          <CardTitle className="text-sm">C. Collaboration Opportunities</CardTitle>
          {openSections.opportunities ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
        </CardHeader>
        {openSections.opportunities && (
          <CardContent className="space-y-3 text-sm">
            <div className="rounded-[10px] border border-[var(--accent)]/30 bg-[var(--accent)]/10 p-3">
              <span className="text-[11px] uppercase tracking-wider text-[var(--accent)] font-semibold">
                Strongest Opportunity
              </span>
              <p className="font-medium mt-0.5">{current.opportunities.strongest_collaboration}</p>
            </div>
            <p className="text-xs text-[var(--muted)]">{current.opportunities.why_needed}</p>
            <div className="flex flex-wrap gap-1.5">
              {current.opportunities.matching_services?.map((s, i) => (
                <Badge key={i} className="bg-[var(--elevated)] border-[var(--border)]">
                  {s}
                </Badge>
              ))}
            </div>
            <ClaimsList verified={current.opportunities.verified} assumptions={current.opportunities.assumptions} />
          </CardContent>
        )}
      </Card>

      {/* Section D: Decision Maker */}
      <Card>
        <CardHeader
          className="cursor-pointer flex flex-row items-center justify-between"
          onClick={() => toggle('decision_maker')}
        >
          <CardTitle className="text-sm">D. Decision Maker & Channel</CardTitle>
          {openSections.decision_maker ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
        </CardHeader>
        {openSections.decision_maker && (
          <CardContent className="space-y-3 text-sm">
            <div className="flex flex-wrap gap-4 text-xs">
              <div>
                <span className="text-[var(--muted)] block">Best Role</span>
                <span className="font-semibold">{current.decision_maker.best_role}</span>
              </div>
              <div>
                <span className="text-[var(--muted)] block">Best Channel</span>
                <span className="font-semibold capitalize">{current.decision_maker.best_channel}</span>
              </div>
              {current.decision_maker.matching_contact_name && (
                <div>
                  <span className="text-[var(--muted)] block">Matching Contact</span>
                  <span className="font-semibold text-[var(--accent)]">
                    {current.decision_maker.matching_contact_name}
                  </span>
                </div>
              )}
            </div>
            <p className="text-xs text-[var(--muted)]">{current.decision_maker.rationale}</p>
            <ClaimsList
              verified={current.decision_maker.verified}
              assumptions={current.decision_maker.assumptions}
            />
          </CardContent>
        )}
      </Card>

      {/* Section E: Outreach Strategy */}
      <Card>
        <CardHeader
          className="cursor-pointer flex flex-row items-center justify-between"
          onClick={() => toggle('outreach_strategy')}
        >
          <CardTitle className="text-sm">E. Outreach Strategy</CardTitle>
          {openSections.outreach_strategy ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
        </CardHeader>
        {openSections.outreach_strategy && (
          <CardContent className="space-y-3 text-sm">
            <p>
              <strong>Angle:</strong> {current.outreach_strategy.angle}
            </p>
            <div>
              <p className="text-xs font-semibold text-[var(--muted)] mb-1">Selling Points</p>
              <ul className="space-y-1 text-xs">
                {current.outreach_strategy.selling_points?.map((p, i) => (
                  <li key={i}>• {p}</li>
                ))}
              </ul>
            </div>
            {current.outreach_strategy.objections?.length > 0 && (
              <div>
                <p className="text-xs font-semibold text-[var(--muted)] mb-1">Likely Objections</p>
                <div className="space-y-2">
                  {current.outreach_strategy.objections.map((o, i) => (
                    <div key={i} className="rounded-lg bg-[var(--bg)] p-2.5 border border-[var(--border)] text-xs">
                      <p className="font-medium">"{o.objection}"</p>
                      <p className="text-[var(--muted)] mt-0.5">→ {o.handling}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}
            <p className="text-xs">
              <strong>Recommended CTA:</strong> {current.outreach_strategy.recommended_cta}
            </p>
            <ClaimsList
              verified={current.outreach_strategy.verified}
              assumptions={current.outreach_strategy.assumptions}
            />
          </CardContent>
        )}
      </Card>
    </div>
  );
}
