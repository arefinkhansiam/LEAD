import { useEffect, useState } from 'react';
import JSZip from 'jszip';
import Papa from 'papaparse';
import {
  Settings as SettingsIcon,
  Download,
  Trash2,
  Plus,
  RotateCcw,
  LogOut,
  Save,
} from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import { useTheme } from '@/contexts/ThemeContext';
import { supabase } from '@/lib/supabase';
import type { Company, ImportHistory, Tag } from '@/types/database';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card';
import { Input, Label, Select } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';

export function SettingsPage() {
  const { user, profile, refreshProfile, signOutEverywhere } = useAuth();
  const { theme, setTheme } = useTheme();

  const [fullName, setFullName] = useState(profile?.full_name ?? '');
  const [timezone, setTimezone] = useState(profile?.timezone ?? 'America/New_York');
  const [intervalsText, setIntervalsText] = useState(
    (profile?.default_followup_intervals ?? [3, 7, 14]).join(', ')
  );
  const [creativity, setCreativity] = useState<'focused' | 'balanced' | 'creative'>(
    profile?.ai_preferences?.creativity ?? 'balanced'
  );
  const [msgLength, setMsgLength] = useState<'short' | 'medium' | 'detailed'>(
    profile?.ai_preferences?.message_length ?? 'medium'
  );
  const [saving, setSaving] = useState(false);

  const [tags, setTags] = useState<Tag[]>([]);
  const [newTagName, setNewTagName] = useState('');
  const [newTagColor, setNewTagColor] = useState('#C6F432');

  const [imports, setImports] = useState<ImportHistory[]>([]);
  const [archivedLeads, setArchivedLeads] = useState<Company[]>([]);
  const [exporting, setExporting] = useState(false);

  const [deleteAccountOpen, setDeleteAccountOpen] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deletingAccount, setDeletingAccount] = useState(false);

  useEffect(() => {
    if (!profile) return;
    setFullName(profile.full_name ?? '');
    setTimezone(profile.timezone ?? 'America/New_York');
    setIntervalsText((profile.default_followup_intervals ?? [3, 7, 14]).join(', '));
    setCreativity(profile.ai_preferences?.creativity ?? 'balanced');
    setMsgLength(profile.ai_preferences?.message_length ?? 'medium');
  }, [profile]);

  const loadAuxData = async () => {
    if (!user) return;
    const [{ data: t }, { data: imp }, { data: arch }] = await Promise.all([
      supabase.from('tags').select('*').order('name'),
      supabase.from('import_history').select('*').order('created_at', { ascending: false }).limit(10),
      supabase
        .from('companies')
        .select('*')
        .not('archived_at', 'is', null)
        .order('archived_at', { ascending: false }),
    ]);
    setTags((t as Tag[]) ?? []);
    setImports((imp as ImportHistory[]) ?? []);
    setArchivedLeads((arch as Company[]) ?? []);
  };

  useEffect(() => {
    loadAuxData();
  }, [user]);

  const handleSaveSettings = async () => {
    if (!user) return;
    setSaving(true);
    try {
      const intervals = intervalsText
        .split(',')
        .map((n) => parseInt(n.trim(), 10))
        .filter((n) => !Number.isNaN(n) && n > 0);

      const { error } = await supabase
        .from('profiles')
        .update({
          full_name: fullName.trim() || null,
          timezone: timezone.trim() || 'America/New_York',
          theme,
          default_followup_intervals: intervals.length ? intervals : [3, 7, 14],
          ai_preferences: {
            analysis_model: 'gpt-4o',
            rewrite_model: 'gpt-4o-mini',
            creativity,
            message_length: msgLength,
          },
        })
        .eq('user_id', user.id);

      if (error) throw error;
      await refreshProfile();
      toast.success('Settings saved');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save settings');
    } finally {
      setSaving(false);
    }
  };

  const handleCreateTag = async () => {
    if (!user || !newTagName.trim()) return;
    const { error } = await supabase.from('tags').insert({
      user_id: user.id,
      name: newTagName.trim(),
      color: newTagColor,
    });
    if (error) {
      toast.error(error.message);
      return;
    }
    setNewTagName('');
    toast.success('Tag created');
    loadAuxData();
  };

  const handleFullBackup = async () => {
    if (!user) return;
    setExporting(true);
    try {
      const [
        { data: leads },
        { data: contacts },
        { data: messages },
        { data: conversations },
        { data: followups },
        { data: activities },
      ] = await Promise.all([
        supabase.from('companies').select('*'),
        supabase.from('contacts').select('*'),
        supabase.from('outreach_messages').select('*'),
        supabase.from('conversations').select('*'),
        supabase.from('followups').select('*'),
        supabase.from('activities').select('*'),
      ]);

      const zip = new JSZip();
      const datasets: Record<string, unknown[]> = {
        leads: leads ?? [],
        contacts: contacts ?? [],
        outreach_messages: messages ?? [],
        conversations: conversations ?? [],
        followups: followups ?? [],
        activities: activities ?? [],
      };

      for (const [name, rows] of Object.entries(datasets)) {
        zip.file(`${name}.json`, JSON.stringify(rows, null, 2));
        if (rows.length > 0) {
          zip.file(`${name}.csv`, Papa.unparse(rows as Record<string, unknown>[]));
        }
      }

      const blob = await zip.generateAsync({ type: 'blob' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `leadflow-backup-${new Date().toISOString().slice(0, 10)}.zip`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success('Full backup downloaded');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Backup failed');
    } finally {
      setExporting(false);
    }
  };

  const handleDeleteAccount = async () => {
    if (deleteConfirmText !== 'DELETE') return;
    setDeletingAccount(true);
    try {
      const { error } = await supabase.rpc('delete_my_account_data');
      if (error) throw error;
      await signOutEverywhere();
      toast.success('All your account data has been wiped.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to wipe data');
    } finally {
      setDeletingAccount(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <SettingsIcon className="h-6 w-6 text-[var(--accent)]" />
            Settings
          </h1>
          <p className="text-sm text-[var(--muted)] mt-0.5">
            Account, theme, follow-up cadence, tags, and data ownership.
          </p>
        </div>
        <Button onClick={handleSaveSettings} loading={saving}>
          <Save className="h-4 w-4" /> Save Settings
        </Button>
      </div>

      {/* Account & Theme */}
      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Account & Appearance</CardTitle>
        </CardHeader>
        <CardContent className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <Label>Full Name</Label>
            <Input value={fullName} onChange={(e) => setFullName(e.target.value)} />
          </div>
          <div>
            <Label>Email</Label>
            <Input value={user?.email ?? ''} disabled />
          </div>
          <div>
            <Label>Theme</Label>
            <Select
              value={theme}
              onChange={(e) => setTheme(e.target.value as 'dark' | 'light')}
            >
              <option value="dark">Dark (Default)</option>
              <option value="light">Light</option>
            </Select>
          </div>
          <div>
            <Label>Timezone (IANA)</Label>
            <Input
              value={timezone}
              onChange={(e) => setTimezone(e.target.value)}
              placeholder="America/New_York"
            />
          </div>
          <div className="sm:col-span-2 flex justify-end">
            <Button variant="secondary" size="sm" onClick={signOutEverywhere}>
              <LogOut className="h-4 w-4" /> Sign Out Everywhere
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Follow-ups & AI */}
      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Follow-up Cadence & AI Preferences</CardTitle>
        </CardHeader>
        <CardContent className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <Label>Default Follow-up Intervals (days)</Label>
            <Input
              value={intervalsText}
              onChange={(e) => setIntervalsText(e.target.value)}
              placeholder="3, 7, 14"
            />
          </div>
          <div>
            <Label>AI Creativity</Label>
            <Select
              value={creativity}
              onChange={(e) =>
                setCreativity(e.target.value as 'focused' | 'balanced' | 'creative')
              }
            >
              <option value="focused">Focused</option>
              <option value="balanced">Balanced</option>
              <option value="creative">Creative</option>
            </Select>
          </div>
          <div>
            <Label>Default Message Length</Label>
            <Select
              value={msgLength}
              onChange={(e) => setMsgLength(e.target.value as 'short' | 'medium' | 'detailed')}
            >
              <option value="short">Short</option>
              <option value="medium">Medium</option>
              <option value="detailed">Detailed</option>
            </Select>
          </div>
        </CardContent>
      </Card>

      {/* Tag Manager */}
      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Tag Manager</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <Input
              value={newTagName}
              onChange={(e) => setNewTagName(e.target.value)}
              placeholder="New tag name"
              className="w-48"
            />
            <input
              type="color"
              value={newTagColor}
              onChange={(e) => setNewTagColor(e.target.value)}
              aria-label="Tag color"
              className="h-10 w-12 rounded-[10px] border border-[var(--border)] bg-[var(--bg)] cursor-pointer"
            />
            <Button size="sm" onClick={handleCreateTag}>
              <Plus className="h-4 w-4" /> Add Tag
            </Button>
          </div>
          <div className="flex flex-wrap gap-2">
            {tags.map((t) => (
              <div
                key={t.id}
                className="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-[var(--border)] bg-[var(--bg)] text-xs"
              >
                <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: t.color }} />
                <span>{t.name}</span>
                <button
                  type="button"
                  aria-label={`Delete tag ${t.name}`}
                  onClick={async () => {
                    await supabase.from('tags').delete().eq('id', t.id);
                    loadAuxData();
                  }}
                  className="text-[var(--muted)] hover:text-[var(--danger)] cursor-pointer"
                >
                  ×
                </button>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Data Export & Import History */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle className="text-sm">Data Backup & Import History</CardTitle>
            <CardDescription>Download a full ZIP archive (CSV + JSON) of your CRM.</CardDescription>
          </div>
          <Button variant="secondary" size="sm" onClick={handleFullBackup} loading={exporting}>
            <Download className="h-4 w-4" /> Full Backup (ZIP)
          </Button>
        </CardHeader>
        <CardContent className="space-y-2 text-xs">
          {imports.length === 0 ? (
            <p className="text-[var(--muted)]">No CSV imports yet.</p>
          ) : (
            imports.map((imp) => (
              <div
                key={imp.id}
                className="flex items-center justify-between rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2"
              >
                <span>
                  <strong>{imp.filename}</strong> — {imp.created_count} created, {imp.skipped_count} skipped,{' '}
                  {imp.failed_count} failed
                </span>
                <span className="font-mono text-[var(--muted)]">
                  {new Date(imp.created_at).toLocaleDateString()}
                </span>
              </div>
            ))
          )}
        </CardContent>
      </Card>

      {/* Archived Leads */}
      {archivedLeads.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">Archived Leads (Restore within 30 days)</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            {archivedLeads.map((lead) => (
              <div
                key={lead.id}
                className="flex items-center justify-between rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2"
              >
                <span>{lead.name}</span>
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={async () => {
                      await supabase.from('companies').update({ archived_at: null }).eq('id', lead.id);
                      toast.success(`Restored "${lead.name}"`);
                      loadAuxData();
                    }}
                  >
                    <RotateCcw className="h-3.5 w-3.5" /> Restore
                  </Button>
                  <Button
                    size="sm"
                    variant="danger"
                    onClick={async () => {
                      await supabase.from('companies').delete().eq('id', lead.id);
                      toast.success(`Permanently deleted "${lead.name}"`);
                      loadAuxData();
                    }}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Danger Zone */}
      <Card className="border-red-500/30">
        <CardHeader>
          <CardTitle className="text-sm text-red-400">Danger Zone</CardTitle>
          <CardDescription>
            Permanently wipe all your leads, contacts, messages, analyses, and business profile.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button variant="danger" onClick={() => setDeleteAccountOpen(true)}>
            <Trash2 className="h-4 w-4" /> Delete All My Data
          </Button>
        </CardContent>
      </Card>

      <Modal
        open={deleteAccountOpen}
        onClose={() => setDeleteAccountOpen(false)}
        title="Delete All Account Data?"
        description="This action cannot be undone. Type DELETE below to confirm."
        maxWidth="max-w-sm"
      >
        <div className="space-y-4">
          <Input
            value={deleteConfirmText}
            onChange={(e) => setDeleteConfirmText(e.target.value)}
            placeholder="Type DELETE"
          />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setDeleteAccountOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              disabled={deleteConfirmText !== 'DELETE'}
              loading={deletingAccount}
              onClick={handleDeleteAccount}
            >
              Confirm Wipe
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
