import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon: LucideIcon;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center text-center rounded-[16px] border border-dashed border-[var(--border)] bg-[var(--surface)]/50 px-6 py-12">
      <div className="h-12 w-12 rounded-2xl bg-[var(--elevated)] border border-[var(--border)] flex items-center justify-center mb-4">
        <Icon className="h-5 w-5 text-[var(--accent)]" />
      </div>
      <h3 className="text-base font-semibold">{title}</h3>
      <p className="text-sm text-[var(--muted)] max-w-md mt-1.5">{description}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
