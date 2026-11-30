import type { ReactNode } from 'react';
import { STATUS_MAP, type StatusColorFamily } from '@/lib/constants';
import { cn, getScoreTier } from '@/lib/utils';
import type { LeadStatus, ProvenanceState } from '@/types/database';

const FAMILY_CLASSES: Record<StatusColorFamily, string> = {
  grey: 'bg-zinc-500/15 text-zinc-300 border-zinc-500/30 light:text-zinc-700',
  blue: 'bg-sky-500/15 text-sky-400 border-sky-500/30',
  amber: 'bg-amber-500/15 text-amber-400 border-amber-500/30',
  lime: 'bg-[#C6F432]/15 text-[#C6F432] border-[#C6F432]/30',
  red: 'bg-red-500/15 text-red-400 border-red-500/30',
};

export function Badge({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap',
        className
      )}
    >
      {children}
    </span>
  );
}

export function StatusBadge({ status }: { status: LeadStatus }) {
  const meta = STATUS_MAP[status] ?? { label: status, colorFamily: 'grey' as StatusColorFamily };
  return <Badge className={FAMILY_CLASSES[meta.colorFamily]}>{meta.label}</Badge>;
}

export function ProvenanceBadge({ state }: { state: ProvenanceState }) {
  if (state === 'verified') {
    return (
      <Badge className="bg-emerald-500/15 text-emerald-400 border-emerald-500/30 text-[11px] px-2 py-0">
        Verified
      </Badge>
    );
  }
  if (state === 'assumed') {
    return (
      <Badge className="bg-amber-500/15 text-amber-400 border-amber-500/30 text-[11px] px-2 py-0">
        Inferred
      </Badge>
    );
  }
  return (
    <Badge className="bg-red-500/15 text-red-400 border-red-500/30 text-[11px] px-2 py-0">
      Missing
    </Badge>
  );
}

export function ScoreRing({
  score,
  size = 40,
  onClick,
}: {
  score: number | null | undefined;
  size?: number;
  onClick?: () => void;
}) {
  const tier = getScoreTier(score);
  const val = score ?? 0;
  const radius = (size - 6) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (val / 100) * circumference;

  const Wrapper = onClick ? 'button' : 'div';

  return (
    <Wrapper
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      title={score != null ? `Lead Score: ${score}/100 (${tier.label})` : 'Not scored yet'}
      className={cn(
        'relative inline-flex items-center justify-center shrink-0',
        onClick && 'cursor-pointer hover:scale-105 transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] rounded-full'
      )}
      style={{ width: size, height: size }}
    >
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="var(--border)"
          strokeWidth={3}
        />
        {score !== null && score !== undefined && (
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke={tier.color}
            strokeWidth={3}
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            strokeLinecap="round"
          />
        )}
      </svg>
      <span className="absolute font-mono text-[11px] font-semibold">
        {score !== null && score !== undefined ? score : '—'}
      </span>
    </Wrapper>
  );
}
