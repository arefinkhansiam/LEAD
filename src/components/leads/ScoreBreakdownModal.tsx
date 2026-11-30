import type { AiAnalysis } from '@/types/database';
import { getScoreTier } from '@/lib/utils';
import { Modal } from '@/components/ui/Modal';
import { Badge, ScoreRing } from '@/components/ui/Badge';

export function ScoreBreakdownModal({
  open,
  onClose,
  analysis,
  score,
}: {
  open: boolean;
  onClose: () => void;
  analysis: AiAnalysis | null;
  score: number | null;
}) {
  const tier = getScoreTier(score);
  const sb = analysis?.score_breakdown;

  const bars = sb
    ? [
        { label: 'Business Relevance', value: sb.business_relevance, max: 25 },
        { label: 'Service Compatibility', value: sb.service_compatibility, max: 25 },
        { label: 'Potential Demand', value: sb.potential_demand, max: 20 },
        { label: 'Contact Availability', value: sb.contact_availability, max: 15 },
        { label: 'Collaboration Potential', value: sb.collaboration_potential, max: 15 },
      ]
    : [];

  return (
    <Modal open={open} onClose={onClose} title="Lead Quality Score Breakdown" maxWidth="max-w-lg">
      {!analysis || !sb ? (
        <p className="text-sm text-[var(--muted)]">
          Run an AI Analysis on this lead to generate a detailed score breakdown.
        </p>
      ) : (
        <div className="space-y-5">
          <div className="flex items-center gap-4">
            <ScoreRing score={score} size={56} />
            <div>
              <div className="flex items-center gap-2">
                <span className={`font-semibold ${tier.textClass}`}>{tier.label} Fit</span>
                <Badge className="bg-[var(--elevated)] border-[var(--border)] text-[var(--muted)] capitalize">
                  {sb.confidence} confidence
                </Badge>
              </div>
              {sb.capped_due_to_missing_data && (
                <p className="text-xs text-amber-400 mt-1">
                  Score capped due to missing contact or company info.
                </p>
              )}
            </div>
          </div>

          <div className="space-y-3">
            {bars.map((b) => (
              <div key={b.label} className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span>{b.label}</span>
                  <span className="font-mono text-[var(--muted)]">
                    {b.value} / {b.max}
                  </span>
                </div>
                <div className="h-2 rounded-full bg-[var(--elevated)] overflow-hidden">
                  <div
                    className="h-full bg-[var(--accent)] rounded-full"
                    style={{ width: `${(b.value / b.max) * 100}%` }}
                  />
                </div>
              </div>
            ))}
          </div>

          {analysis.score_explanation && (
            <div className="rounded-[10px] border border-[var(--border)] bg-[var(--bg)] p-3 text-xs leading-relaxed">
              {analysis.score_explanation}
            </div>
          )}

          {sb.how_to_improve?.length > 0 && (
            <div>
              <p className="text-xs font-semibold mb-1.5">How to improve this score</p>
              <ul className="space-y-1 text-xs text-[var(--muted)]">
                {sb.how_to_improve.map((item, idx) => (
                  <li key={idx}>• {item}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
