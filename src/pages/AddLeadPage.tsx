import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Sparkles, FileText, Plus, Trash2, Save } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabase';
import { isValidUrl } from '@/lib/utils';
import { CHANNELS } from '@/lib/constants';
import {
  createLeadWithRelations,
  findDuplicateCompanies,
  mergeLeadIntoExisting,
  type DuplicateMatch,
  type NewContactInput,
  type NewLeadInput,
} from '@/lib/leads';
import type { OutreachChannel, Tag } from '@/types/database';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Input, Label, Select, Textarea } from '@/components/ui/Input';
import { DuplicateCompareModal } from '@/components/leads/DuplicateCompareModal';
import { AiResearchPage } from './AiResearchPage';

export function AddLeadPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [tab, setTab] = useState<'ai' | 'manual'>('ai');
  const [saving, setSaving] = useState(false);

  const [tags, setTags] = useState<Tag[]>([]);
  const [selectedTagIds, setSelectedTagIds] = useState<string[]>([]);

  const [company, setCompany] = useState({
    name: '',
    website: '',
    industry: '',
    country: '',
    company_size: '',
    description: '',
    linkedin_url: '',
    instagram_url: '',
    services_offered: '',
    marketing_strategy: '',
    lead_source: 'Manual',
    primary_channel: '' as OutreachChannel | '',
    notes: '',
  });

  const [contacts, setContacts] = useState<NewContactInput[]>([
    { full_name: '', job_title: '', email: '', phone: '', linkedin_url: '', telegram: '', is_primary: true },
  ]);

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [dupMatches, setDupMatches] = useState<DuplicateMatch[]>([]);

  useEffect(() => {
    if (!user) return;
    supabase
      .from('tags')
      .select('*')
      .eq('user_id', user.id)
      .order('name')
      .then(({ data }) => setTags((data as Tag[]) ?? []));
  }, [user]);

  const validate = (): boolean => {
    const next: Record<string, string> = {};
    if (!company.name.trim()) next.name = 'Company name is required.';
    if (company.website && !isValidUrl(company.website)) next.website = 'Enter a valid URL.';
    if (company.linkedin_url && !isValidUrl(company.linkedin_url)) next.linkedin_url = 'Enter a valid URL.';

    const hasContact = contacts.some(
      (c) => c.full_name.trim() && (c.email?.trim() || c.phone?.trim() || c.linkedin_url?.trim() || c.telegram?.trim())
    );
    if (!company.website.trim() && !hasContact) {
      next.website = 'Provide at least a website or a contact with email/phone/social.';
    }

    contacts.forEach((c, idx) => {
      if (c.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c.email.trim())) {
        next[`contact_email_${idx}`] = 'Invalid email format.';
      }
      if (c.phone && !/^[+\d\s().-]{6,25}$/.test(c.phone.trim())) {
        next[`contact_phone_${idx}`] = 'Invalid phone format.';
      }
    });

    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const buildInput = (): NewLeadInput => ({
    ...company,
    primary_channel: company.primary_channel || null,
    contacts: contacts.filter((c) => c.full_name.trim()),
    tagIds: selectedTagIds,
  });

  const handleManualSubmit = async (skipDupCheck = false) => {
    if (!user) return;
    if (!validate()) {
      toast.error('Please fix the highlighted fields.');
      return;
    }

    const input = buildInput();
    if (!skipDupCheck) {
      const emails = (input.contacts ?? []).map((c) => c.email ?? '').filter(Boolean);
      const matches = await findDuplicateCompanies(user.id, {
        name: input.name,
        website: input.website,
        emails,
      });
      if (matches.length > 0) {
        setDupMatches(matches);
        return;
      }
    }

    setSaving(true);
    try {
      const created = await createLeadWithRelations(user.id, input);
      toast.success(`Lead "${created.name}" created`);
      navigate(`/leads/${created.id}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to create lead');
    } finally {
      setSaving(false);
    }
  };

  const handleMerge = async (existingId: string) => {
    if (!user) return;
    const match = dupMatches.find((m) => m.company.id === existingId);
    if (!match) return;
    setSaving(true);
    try {
      const merged = await mergeLeadIntoExisting(user.id, match.company, buildInput());
      setDupMatches([]);
      toast.success(`Merged into "${merged.name}"`);
      navigate(`/leads/${merged.id}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Merge failed');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Add New Lead</h1>
          <p className="text-sm text-[var(--muted)] mt-1">
            Use Quick Paste (AI) to extract from raw research, or enter details manually.
          </p>
        </div>

        <div className="inline-flex rounded-[12px] border border-[var(--border)] bg-[var(--surface)] p-1">
          <button
            type="button"
            onClick={() => setTab('ai')}
            className={`flex items-center gap-2 px-4 py-2 rounded-[10px] text-xs font-medium transition-colors cursor-pointer ${
              tab === 'ai'
                ? 'bg-[var(--accent)] text-[var(--accent-fg)] font-semibold'
                : 'text-[var(--muted)] hover:text-[var(--text)]'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" /> Quick Paste (AI)
          </button>
          <button
            type="button"
            onClick={() => setTab('manual')}
            className={`flex items-center gap-2 px-4 py-2 rounded-[10px] text-xs font-medium transition-colors cursor-pointer ${
              tab === 'manual'
                ? 'bg-[var(--accent)] text-[var(--accent-fg)] font-semibold'
                : 'text-[var(--muted)] hover:text-[var(--text)]'
            }`}
          >
            <FileText className="h-3.5 w-3.5" /> Manual Form
          </button>
        </div>
      </div>

      {tab === 'ai' ? (
        <AiResearchPage embedded />
      ) : (
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Company Information</CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <Label htmlFor="m-name">Company Name *</Label>
                <Input
                  id="m-name"
                  value={company.name}
                  onChange={(e) => setCompany({ ...company, name: e.target.value })}
                  error={errors.name}
                  placeholder="Acme Inc."
                />
              </div>
              <div>
                <Label htmlFor="m-web">Website</Label>
                <Input
                  id="m-web"
                  value={company.website}
                  onChange={(e) => setCompany({ ...company, website: e.target.value })}
                  error={errors.website}
                  placeholder="https://acme.com"
                />
              </div>
              <div>
                <Label htmlFor="m-ind">Industry</Label>
                <Input
                  id="m-ind"
                  value={company.industry}
                  onChange={(e) => setCompany({ ...company, industry: e.target.value })}
                  placeholder="B2B SaaS"
                />
              </div>
              <div>
                <Label htmlFor="m-country">Country</Label>
                <Input
                  id="m-country"
                  value={company.country}
                  onChange={(e) => setCompany({ ...company, country: e.target.value })}
                  placeholder="United States"
                />
              </div>
              <div>
                <Label htmlFor="m-size">Company Size</Label>
                <Input
                  id="m-size"
                  value={company.company_size}
                  onChange={(e) => setCompany({ ...company, company_size: e.target.value })}
                  placeholder="10-50"
                />
              </div>
              <div>
                <Label htmlFor="m-chan">Preferred Channel</Label>
                <Select
                  id="m-chan"
                  value={company.primary_channel}
                  onChange={(e) =>
                    setCompany({ ...company, primary_channel: e.target.value as OutreachChannel | '' })
                  }
                >
                  <option value="">Auto / Not set</option>
                  {CHANNELS.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <Label htmlFor="m-li">LinkedIn URL</Label>
                <Input
                  id="m-li"
                  value={company.linkedin_url}
                  onChange={(e) => setCompany({ ...company, linkedin_url: e.target.value })}
                  error={errors.linkedin_url}
                  placeholder="https://linkedin.com/company/acme"
                />
              </div>
              <div>
                <Label htmlFor="m-src">Lead Source</Label>
                <Input
                  id="m-src"
                  value={company.lead_source}
                  onChange={(e) => setCompany({ ...company, lead_source: e.target.value })}
                  placeholder="LinkedIn, Referral, Cold Research..."
                />
              </div>
              <div className="sm:col-span-2">
                <Label htmlFor="m-desc">Description</Label>
                <Textarea
                  id="m-desc"
                  value={company.description}
                  onChange={(e) => setCompany({ ...company, description: e.target.value })}
                  placeholder="What does the company do?"
                />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle>Contacts</CardTitle>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() =>
                  setContacts([
                    ...contacts,
                    { full_name: '', job_title: '', email: '', phone: '', linkedin_url: '', telegram: '', is_primary: false },
                  ])
                }
              >
                <Plus className="h-4 w-4" /> Add Contact
              </Button>
            </CardHeader>
            <CardContent className="space-y-3">
              {contacts.map((c, idx) => (
                <div
                  key={idx}
                  className="rounded-[12px] border border-[var(--border)] bg-[var(--bg)] p-3.5 space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <label className="flex items-center gap-2 text-xs cursor-pointer">
                      <input
                        type="radio"
                        name="primary_contact"
                        checked={Boolean(c.is_primary)}
                        onChange={() =>
                          setContacts(
                            contacts.map((item, i) => ({ ...item, is_primary: i === idx }))
                          )
                        }
                        className="accent-[var(--accent)]"
                      />
                      Primary Contact
                    </label>
                    {contacts.length > 1 && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label="Remove contact"
                        onClick={() => setContacts(contacts.filter((_, i) => i !== idx))}
                      >
                        <Trash2 className="h-4 w-4 text-[var(--danger)]" />
                      </Button>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <Input
                      placeholder="Full Name"
                      value={c.full_name}
                      onChange={(e) => {
                        const copy = [...contacts];
                        copy[idx] = { ...copy[idx], full_name: e.target.value };
                        setContacts(copy);
                      }}
                    />
                    <Input
                      placeholder="Job Title"
                      value={c.job_title ?? ''}
                      onChange={(e) => {
                        const copy = [...contacts];
                        copy[idx] = { ...copy[idx], job_title: e.target.value };
                        setContacts(copy);
                      }}
                    />
                    <Input
                      placeholder="Email"
                      value={c.email ?? ''}
                      error={errors[`contact_email_${idx}`]}
                      onChange={(e) => {
                        const copy = [...contacts];
                        copy[idx] = { ...copy[idx], email: e.target.value };
                        setContacts(copy);
                      }}
                    />
                    <Input
                      placeholder="Phone"
                      value={c.phone ?? ''}
                      error={errors[`contact_phone_${idx}`]}
                      onChange={(e) => {
                        const copy = [...contacts];
                        copy[idx] = { ...copy[idx], phone: e.target.value };
                        setContacts(copy);
                      }}
                    />
                    <Input
                      placeholder="LinkedIn URL"
                      value={c.linkedin_url ?? ''}
                      onChange={(e) => {
                        const copy = [...contacts];
                        copy[idx] = { ...copy[idx], linkedin_url: e.target.value };
                        setContacts(copy);
                      }}
                    />
                    <Input
                      placeholder="Telegram @handle"
                      value={c.telegram ?? ''}
                      onChange={(e) => {
                        const copy = [...contacts];
                        copy[idx] = { ...copy[idx], telegram: e.target.value };
                        setContacts(copy);
                      }}
                    />
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>

          {tags.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>Tags</CardTitle>
              </CardHeader>
              <CardContent className="flex flex-wrap gap-2">
                {tags.map((t) => {
                  const selected = selectedTagIds.includes(t.id);
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() =>
                        setSelectedTagIds(
                          selected
                            ? selectedTagIds.filter((id) => id !== t.id)
                            : [...selectedTagIds, t.id]
                        )
                      }
                      className={`px-3 py-1 rounded-full text-xs font-medium border transition-colors cursor-pointer ${
                        selected
                          ? 'bg-[var(--accent)]/20 border-[var(--accent)] text-[var(--text)]'
                          : 'bg-[var(--bg)] border-[var(--border)] text-[var(--muted)]'
                      }`}
                    >
                      {t.name}
                    </button>
                  );
                })}
              </CardContent>
            </Card>
          )}

          <div className="flex justify-end gap-3">
            <Button variant="secondary" onClick={() => navigate('/leads')}>
              Cancel
            </Button>
            <Button onClick={() => handleManualSubmit(false)} loading={saving}>
              <Save className="h-4 w-4" /> Save Lead
            </Button>
          </div>
        </div>
      )}

      <DuplicateCompareModal
        open={dupMatches.length > 0}
        onClose={() => setDupMatches([])}
        matches={dupMatches}
        incoming={buildInput()}
        onMerge={handleMerge}
        onKeepBoth={() => {
          setDupMatches([]);
          handleManualSubmit(true);
        }}
        loading={saving}
      />
    </div>
  );
}
