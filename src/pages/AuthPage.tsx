import { useState, type FormEvent } from 'react';
import { Sparkles, Mail, Lock, User, ArrowRight, CheckCircle2 } from 'lucide-react';
import { toast } from 'sonner';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { Button } from '@/components/ui/Button';
import { Input, Label } from '@/components/ui/Input';
import { Card, CardContent } from '@/components/ui/Card';

type AuthMode = 'signin' | 'signup' | 'forgot';

export function AuthPage() {
  const [mode, setMode] = useState<AuthMode>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [loading, setLoading] = useState(false);
  const [verificationSent, setVerificationSent] = useState(false);
  const [resetSent, setResetSent] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!isSupabaseConfigured) {
      toast.error('Configure VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in .env first.');
      return;
    }

    setLoading(true);
    try {
      if (mode === 'signin') {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        toast.success('Signed in');
      } else if (mode === 'signup') {
        const { error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            data: { full_name: fullName.trim() },
            emailRedirectTo: window.location.origin,
          },
        });
        if (error) throw error;
        setVerificationSent(true);
        toast.success('Account created! Check your email to verify.');
      } else {
        const { error } = await supabase.auth.resetPasswordForEmail(email, {
          redirectTo: `${window.location.origin}/settings`,
        });
        if (error) throw error;
        setResetSent(true);
        toast.success('Password reset link sent.');
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    if (!isSupabaseConfigured) {
      toast.error('Configure Supabase environment variables first.');
      return;
    }
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: window.location.origin },
    });
    if (error) toast.error(error.message);
  };

  return (
    <div className="min-h-screen flex flex-col items-center justify-center p-4 bg-[var(--bg)]">
      <div className="w-full max-w-md space-y-6">
        <div className="text-center space-y-2">
          <div className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--accent)]/15 border border-[var(--accent)]/30">
            <Sparkles className="h-6 w-6 text-[var(--accent)]" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight">LeadFlow AI</h1>
          <p className="text-sm text-[var(--muted)]">
            AI-assisted client acquisition CRM. You stay in control of every message.
          </p>
        </div>

        {!isSupabaseConfigured && (
          <div className="rounded-[12px] border border-amber-500/40 bg-amber-500/10 p-3.5 text-xs text-amber-300">
            <strong>Setup required:</strong> Add <code className="font-mono">VITE_SUPABASE_URL</code> and{' '}
            <code className="font-mono">VITE_SUPABASE_ANON_KEY</code> to <code className="font-mono">.env</code> and run the SQL migrations in <code className="font-mono">supabase/migrations/</code>.
          </div>
        )}

        <Card>
          <CardContent className="p-6">
            {verificationSent ? (
              <div className="text-center space-y-3 py-4">
                <CheckCircle2 className="h-10 w-10 text-[var(--success)] mx-auto" />
                <h2 className="text-lg font-semibold">Check your email</h2>
                <p className="text-sm text-[var(--muted)]">
                  We sent a verification link to <span className="text-[var(--text)] font-medium">{email}</span>.
                </p>
                <Button variant="secondary" className="w-full" onClick={() => { setVerificationSent(false); setMode('signin'); }}>
                  Back to Sign In
                </Button>
              </div>
            ) : resetSent ? (
              <div className="text-center space-y-3 py-4">
                <CheckCircle2 className="h-10 w-10 text-[var(--success)] mx-auto" />
                <h2 className="text-lg font-semibold">Reset email sent</h2>
                <p className="text-sm text-[var(--muted)]">
                  Check <span className="text-[var(--text)] font-medium">{email}</span> for your password reset link.
                </p>
                <Button variant="secondary" className="w-full" onClick={() => { setResetSent(false); setMode('signin'); }}>
                  Back to Sign In
                </Button>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="flex rounded-[10px] bg-[var(--bg)] p-1 border border-[var(--border)]">
                  <button
                    type="button"
                    onClick={() => setMode('signin')}
                    className={`flex-1 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                      mode === 'signin' ? 'bg-[var(--elevated)] text-[var(--text)]' : 'text-[var(--muted)]'
                    }`}
                  >
                    Sign In
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode('signup')}
                    className={`flex-1 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                      mode === 'signup' ? 'bg-[var(--elevated)] text-[var(--text)]' : 'text-[var(--muted)]'
                    }`}
                  >
                    Create Account
                  </button>
                </div>

                {mode === 'signup' && (
                  <div>
                    <Label htmlFor="fullName">Full Name</Label>
                    <div className="relative">
                      <User className="h-4 w-4 text-[var(--muted)] absolute left-3 top-3" />
                      <Input
                        id="fullName"
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="Alex Morgan"
                        className="pl-9"
                        required
                      />
                    </div>
                  </div>
                )}

                <div>
                  <Label htmlFor="email">Email</Label>
                  <div className="relative">
                    <Mail className="h-4 w-4 text-[var(--muted)] absolute left-3 top-3" />
                    <Input
                      id="email"
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@agency.com"
                      className="pl-9"
                      required
                    />
                  </div>
                </div>

                {mode !== 'forgot' && (
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <Label htmlFor="password" className="mb-0">Password</Label>
                      {mode === 'signin' && (
                        <button
                          type="button"
                          onClick={() => setMode('forgot')}
                          className="text-xs text-[var(--accent)] hover:underline cursor-pointer"
                        >
                          Forgot password?
                        </button>
                      )}
                    </div>
                    <div className="relative">
                      <Lock className="h-4 w-4 text-[var(--muted)] absolute left-3 top-3" />
                      <Input
                        id="password"
                        type="password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="••••••••"
                        className="pl-9"
                        minLength={6}
                        required
                      />
                    </div>
                  </div>
                )}

                <Button type="submit" className="w-full" loading={loading}>
                  {mode === 'signin' && 'Sign In'}
                  {mode === 'signup' && 'Create Account'}
                  {mode === 'forgot' && 'Send Reset Link'}
                  <ArrowRight className="h-4 w-4" />
                </Button>

                {mode !== 'forgot' && (
                  <>
                    <div className="relative my-2">
                      <div className="absolute inset-0 flex items-center">
                        <span className="w-full border-t border-[var(--border)]" />
                      </div>
                      <div className="relative flex justify-center text-xs uppercase">
                        <span className="bg-[var(--surface)] px-2 text-[var(--muted)]">or</span>
                      </div>
                    </div>

                    <Button type="button" variant="secondary" className="w-full" onClick={handleGoogleSignIn}>
                      Continue with Google
                    </Button>
                  </>
                )}

                {mode === 'forgot' && (
                  <Button type="button" variant="ghost" className="w-full" onClick={() => setMode('signin')}>
                    Back to Sign In
                  </Button>
                )}
              </form>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
