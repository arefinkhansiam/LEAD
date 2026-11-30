import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, Building2, ArrowRight } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/contexts/AuthContext';
import type { Company } from '@/types/database';
import { StatusBadge } from '@/components/ui/Badge';

const NAV_ITEMS = [
  { label: 'Dashboard', path: '/' },
  { label: 'All Leads', path: '/leads' },
  { label: 'Add New Lead', path: '/leads/new' },
  { label: 'AI Research', path: '/research' },
  { label: 'Outreach Center', path: '/outreach' },
  { label: 'Conversations', path: '/conversations' },
  { label: 'Follow-ups', path: '/followups' },
  { label: 'Pipeline (Kanban)', path: '/pipeline' },
  { label: 'Analytics', path: '/analytics' },
  { label: 'Business Profile', path: '/business-profile' },
  { label: 'Settings', path: '/settings' },
];

export function CommandPalette({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [query, setQuery] = useState('');
  const [leads, setLeads] = useState<Pick<Company, 'id' | 'name' | 'domain' | 'status'>[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open) {
      setQuery('');
      setLeads([]);
      return;
    }
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  useEffect(() => {
    if (!open || !user) return;
    const trimmed = query.trim();
    const timer = setTimeout(async () => {
      setLoading(true);
      let q = supabase
        .from('companies')
        .select('id, name, domain, status')
        .is('archived_at', null)
        .order('updated_at', { ascending: false })
        .limit(6);

      if (trimmed) {
        q = q.or(`name.ilike.%${trimmed}%,domain.ilike.%${trimmed}%`);
      }

      const { data } = await q;
      setLeads((data as Pick<Company, 'id' | 'name' | 'domain' | 'status'>[]) ?? []);
      setLoading(false);
    }, 150);
    return () => clearTimeout(timer);
  }, [query, open, user]);

  if (!open) return null;

  const filteredPages = NAV_ITEMS.filter((item) =>
    item.label.toLowerCase().includes(query.trim().toLowerCase())
  );

  const go = (path: string) => {
    navigate(path);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] p-4 bg-black/70 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-xl rounded-[16px] border border-[var(--border)] bg-[var(--surface)] shadow-2xl overflow-hidden">
        <div className="flex items-center gap-3 px-4 py-3 border-b border-[var(--border)]">
          <Search className="h-4 w-4 text-[var(--muted)]" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search leads by name/domain or jump to a page..."
            className="w-full bg-transparent text-sm text-[var(--text)] placeholder:text-[var(--muted)] focus:outline-none"
          />
          <kbd className="text-[11px] font-mono text-[var(--muted)] border border-[var(--border)] rounded px-1.5 py-0.5">
            ESC
          </kbd>
        </div>

        <div className="max-h-[60vh] overflow-y-auto p-2 space-y-3">
          {leads.length > 0 && (
            <div>
              <p className="px-2.5 py-1 text-[11px] font-medium uppercase tracking-wider text-[var(--muted)]">
                Leads {loading ? '…' : ''}
              </p>
              {leads.map((lead) => (
                <button
                  key={lead.id}
                  type="button"
                  onClick={() => go(`/leads/${lead.id}`)}
                  className="w-full flex items-center justify-between gap-3 px-3 py-2 rounded-[10px] hover:bg-[var(--elevated)] text-left transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Building2 className="h-4 w-4 text-[var(--accent)] shrink-0" />
                    <span className="text-sm font-medium truncate">{lead.name}</span>
                    {lead.domain && (
                      <span className="text-xs text-[var(--muted)] font-mono truncate">
                        {lead.domain}
                      </span>
                    )}
                  </div>
                  <StatusBadge status={lead.status} />
                </button>
              ))}
            </div>
          )}

          {filteredPages.length > 0 && (
            <div>
              <p className="px-2.5 py-1 text-[11px] font-medium uppercase tracking-wider text-[var(--muted)]">
                Pages
              </p>
              {filteredPages.map((page) => (
                <button
                  key={page.path}
                  type="button"
                  onClick={() => go(page.path)}
                  className="w-full flex items-center justify-between px-3 py-2 rounded-[10px] hover:bg-[var(--elevated)] text-sm text-left transition-colors cursor-pointer"
                >
                  <span>{page.label}</span>
                  <ArrowRight className="h-3.5 w-3.5 text-[var(--muted)]" />
                </button>
              ))}
            </div>
          )}

          {leads.length === 0 && filteredPages.length === 0 && (
            <p className="py-8 text-center text-sm text-[var(--muted)]">No matching leads or pages.</p>
          )}
        </div>
      </div>
    </div>
  );
}
