import { AlertTriangle, GitMerge, CopyPlus } from 'lucide-react';
import type { DuplicateMatch, NewLeadInput } from '@/lib/leads';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { StatusBadge } from '@/components/ui/Badge';

export function DuplicateCompareModal({
  open,
  onClose,
  matches,
  incoming,
  onMerge,
  onKeepBoth,
  loading,
}: {
  open: boolean;
  onClose: () => void;
  matches: DuplicateMatch[];
  incoming: NewLeadInput;
  onMerge: (existingId: string) => void;
  onKeepBoth: () => void;
  loading?: boolean;
}) {
  const firstMatch = matches[0];
  if (!firstMatch) return null;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Possible Duplicate Lead Detected"
      description={firstMatch.reason}
      maxWidth="max-w-2xl"
    >
      <div className="space-y-4">
        <div className="flex items-start gap-2.5 rounded-[10px] border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-300">
          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400 mt-0.5" />
          <span>
            Merging preserves all existing contacts, messages, conversations, and activities while filling in any new details.
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="rounded-[12px] border border-[var(--border)] bg-[var(--bg)] p-3.5 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] uppercase tracking-wider text-[var(--muted)] font-semibold">
                Existing Lead
              </span>
              <StatusBadge status={firstMatch.company.status} />
            </div>
            <p className="font-semibold text-sm">{firstMatch.company.name}</p>
            <p className="text-xs text-[var(--muted)] font-mono">
              {firstMatch.company.domain || firstMatch.company.website || 'No website'}
            </p>
            <p className="text-xs text-[var(--muted)]">
              {firstMatch.company.industry || 'No industry'} • {firstMatch.company.country || 'No country'}
            </p>
          </div>

          <div className="rounded-[12px] border border-[var(--accent)]/40 bg-[var(--accent)]/5 p-3.5 space-y-2">
            <span className="text-[11px] uppercase tracking-wider text-[var(--accent)] font-semibold">
              New Submission
            </span>
            <p className="font-semibold text-sm">{incoming.name}</p>
            <p className="text-xs text-[var(--muted)] font-mono">
              {incoming.website || 'No website'}
            </p>
            <p className="text-xs text-[var(--muted)]">
              {incoming.industry || 'No industry'} • {incoming.country || 'No country'}
            </p>
            <p className="text-xs text-[var(--muted)]">
              Contacts: {(incoming.contacts ?? []).filter((c) => c.full_name.trim()).length}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-[var(--border)]">
          <Button variant="ghost" onClick={onClose} disabled={loading}>
            Cancel
          </Button>
          <Button variant="secondary" onClick={onKeepBoth} loading={loading}>
            <CopyPlus className="h-4 w-4" /> Keep Both
          </Button>
          <Button onClick={() => onMerge(firstMatch.company.id)} loading={loading}>
            <GitMerge className="h-4 w-4" /> Merge into Existing
          </Button>
        </div>
      </div>
    </Modal>
  );
}
