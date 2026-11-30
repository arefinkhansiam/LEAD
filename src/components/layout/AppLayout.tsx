import { useEffect, useState, type ReactNode } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  Users,
  PlusCircle,
  Sparkles,
  Send,
  MessageSquare,
  CalendarClock,
  Kanban,
  BarChart3,
  Briefcase,
  Settings,
  Search,
  Plus,
  Menu,
  X,
  AlertTriangle,
  LogOut,
  Sun,
  Moon,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useTheme } from '@/contexts/ThemeContext';
import { calculateBusinessProfileCompleteness, cn } from '@/lib/utils';
import { Button } from '@/components/ui/Button';
import { CommandPalette } from './CommandPalette';
import { OnboardingWizard } from '@/components/onboarding/OnboardingWizard';

const NAV_LINKS = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/leads', label: 'All Leads', icon: Users },
  { to: '/leads/new', label: 'Add New Lead', icon: PlusCircle },
  { to: '/research', label: 'AI Research', icon: Sparkles },
  { to: '/outreach', label: 'Outreach Center', icon: Send },
  { to: '/conversations', label: 'Conversations', icon: MessageSquare },
  { to: '/followups', label: 'Follow-ups', icon: CalendarClock },
  { to: '/pipeline', label: 'Pipeline', icon: Kanban },
  { to: '/analytics', label: 'Analytics', icon: BarChart3 },
  { to: '/business-profile', label: 'Business Profile', icon: Briefcase },
  { to: '/settings', label: 'Settings', icon: Settings },
];

const MOBILE_TABS = [
  { to: '/', label: 'Home', icon: LayoutDashboard },
  { to: '/leads', label: 'Leads', icon: Users },
  { to: '/research', label: 'AI Input', icon: Sparkles },
  { to: '/followups', label: 'Follow-ups', icon: CalendarClock },
  { to: '/pipeline', label: 'Pipeline', icon: Kanban },
];

export function AppLayout({ children }: { children: ReactNode }) {
  const { profile, businessProfile, signOut } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const location = useLocation();
  const [cmdOpen, setCmdOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [onboardingOpen, setOnboardingOpen] = useState(false);

  useEffect(() => {
    if (profile && !profile.onboarding_completed) {
      setOnboardingOpen(true);
    }
  }, [profile]);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [location.pathname]);

  const { percentage: bpPercent } = calculateBusinessProfileCompleteness(businessProfile);
  const showIncompleteBanner = bpPercent < 60 && location.pathname !== '/business-profile';

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)] flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 border-r border-[var(--border)] bg-[var(--surface)]">
        <div className="flex items-center justify-between px-5 h-16 border-b border-[var(--border)]">
          <Link to="/" className="flex items-center gap-2.5 font-semibold tracking-tight">
            <span className="h-8 w-8 rounded-xl bg-[var(--accent)]/15 border border-[var(--accent)]/40 flex items-center justify-center">
              <Sparkles className="h-4 w-4 text-[var(--accent)]" />
            </span>
            <span>LeadFlow AI</span>
          </Link>
          <button
            type="button"
            onClick={toggleTheme}
            aria-label="Toggle theme"
            className="p-2 rounded-lg text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--elevated)] transition-colors cursor-pointer"
          >
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        </div>

        <div className="p-3 space-y-2 border-b border-[var(--border)]">
          <Button
            className="w-full justify-center"
            size="sm"
            onClick={() => navigate('/leads/new')}
          >
            <Plus className="h-4 w-4" /> Add Lead
          </Button>
          <button
            type="button"
            onClick={() => setCmdOpen(true)}
            className="w-full flex items-center justify-between px-3 py-2 rounded-[10px] border border-[var(--border)] bg-[var(--bg)] text-xs text-[var(--muted)] hover:text-[var(--text)] transition-colors cursor-pointer"
          >
            <span className="flex items-center gap-2">
              <Search className="h-3.5 w-3.5" /> Quick search...
            </span>
            <kbd className="font-mono text-[10px] border border-[var(--border)] rounded px-1">
              Ctrl K
            </kbd>
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-1" aria-label="Primary">
          {NAV_LINKS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                className={({ isActive }) =>
                  cn(
                    'flex items-center gap-3 px-3 py-2 rounded-[10px] text-sm font-medium transition-colors',
                    isActive
                      ? 'bg-[var(--accent)]/15 text-[var(--accent)] border border-[var(--accent)]/30'
                      : 'text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--elevated)]'
                  )
                }
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="p-3 border-t border-[var(--border)] flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-xs font-medium truncate">{profile?.full_name || 'Account'}</p>
            <p className="text-[11px] text-[var(--muted)] truncate">
              Profile {bpPercent}% complete
            </p>
          </div>
          <Button variant="ghost" size="icon" aria-label="Sign out" onClick={signOut}>
            <LogOut className="h-4 w-4" />
          </Button>
        </div>
      </aside>

      {/* Mobile Top Bar */}
      <div className="lg:hidden fixed top-0 inset-x-0 z-30 h-14 border-b border-[var(--border)] bg-[var(--surface)]/95 backdrop-blur flex items-center justify-between px-4">
        <Link to="/" className="flex items-center gap-2 font-semibold text-sm">
          <Sparkles className="h-4 w-4 text-[var(--accent)]" />
          LeadFlow AI
        </Link>
        <div className="flex items-center gap-1.5">
          <Button
            variant="ghost"
            size="icon"
            aria-label="Search"
            onClick={() => setCmdOpen(true)}
          >
            <Search className="h-4 w-4" />
          </Button>
          <Button
            size="sm"
            onClick={() => navigate('/leads/new')}
          >
            <Plus className="h-4 w-4" /> Add
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Open navigation menu"
            onClick={() => setMobileMenuOpen(true)}
          >
            <Menu className="h-5 w-5" />
          </Button>
        </div>
      </div>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div className="fixed inset-0 bg-black/60" onClick={() => setMobileMenuOpen(false)} />
          <div className="relative w-72 max-w-[85vw] bg-[var(--surface)] border-r border-[var(--border)] h-full flex flex-col p-4 z-10">
            <div className="flex items-center justify-between pb-3 border-b border-[var(--border)]">
              <span className="font-semibold flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-[var(--accent)]" /> LeadFlow AI
              </span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation menu"
                className="p-1.5 rounded-lg text-[var(--muted)] hover:bg-[var(--elevated)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto py-3 space-y-1">
              {NAV_LINKS.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.to === '/'}
                    className={({ isActive }) =>
                      cn(
                        'flex items-center gap-3 px-3 py-2.5 rounded-[10px] text-sm font-medium',
                        isActive
                          ? 'bg-[var(--accent)]/15 text-[var(--accent)]'
                          : 'text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--elevated)]'
                      )
                    }
                  >
                    <Icon className="h-4 w-4" />
                    <span>{item.label}</span>
                  </NavLink>
                );
              })}
            </nav>
            <div className="pt-3 border-t border-[var(--border)] flex items-center justify-between">
              <Button variant="ghost" size="sm" onClick={toggleTheme}>
                {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
                {theme === 'dark' ? 'Light' : 'Dark'}
              </Button>
              <Button variant="ghost" size="sm" onClick={signOut}>
                <LogOut className="h-4 w-4" /> Sign out
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 lg:pl-64 pt-14 lg:pt-0 pb-20 lg:pb-8 min-w-0">
        {showIncompleteBanner && (
          <div className="bg-amber-500/10 border-b border-amber-500/30 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs text-amber-300">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
              <span>
                Your Business Profile is <strong>{bpPercent}%</strong> complete. AI outreach quality depends on your saved services, style, and proof.
              </span>
            </div>
            <Button size="sm" variant="secondary" onClick={() => navigate('/business-profile')}>
              Complete Business Profile
            </Button>
          </div>
        )}
        <div className="max-w-7xl mx-auto p-4 sm:p-6 lg:p-8">{children}</div>
      </main>

      {/* Mobile Bottom Tab Bar */}
      <nav
        aria-label="Mobile quick navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 h-16 border-t border-[var(--border)] bg-[var(--surface)]/95 backdrop-blur grid grid-cols-5"
      >
        {MOBILE_TABS.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/'}
              className={({ isActive }) =>
                cn(
                  'flex flex-col items-center justify-center gap-1 text-[10px] font-medium',
                  isActive ? 'text-[var(--accent)]' : 'text-[var(--muted)]'
                )
              }
            >
              <Icon className="h-4 w-4" />
              <span>{item.label}</span>
            </NavLink>
          );
        })}
      </nav>

      <CommandPalette open={cmdOpen} onClose={() => setCmdOpen(false)} />
      <OnboardingWizard open={onboardingOpen} onClose={() => setOnboardingOpen(false)} />
    </div>
  );
}
