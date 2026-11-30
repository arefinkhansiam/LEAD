import { useEffect, useState } from 'react';
import {
  Briefcase,
  Plus,
  Trash2,
  AlertCircle,
  Sparkles,
  History,
  RotateCcw,
  Save,
} from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabase';
import { calculateBusinessProfileCompleteness } from '@/lib/utils';
import type {
  BusinessProfile,
  BusinessProfileVersion,
  CaseStudyItem,
  PortfolioLinkItem,
  ServiceItem,
} from '@/types/database';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card';
import { Input, Label, Select, Textarea } from '@/components/ui/Input';
import { Badge } from '@/components/ui/Badge';

export function BusinessProfilePage() {
  const { user, businessProfile, refreshProfile } = useAuth();
  const [saving, setSaving] = useState(false);
  const [versions, setVersions] = useState<BusinessProfileVersion[]>([]);
  const [showHistory, setShowHistory] = useState(false);

  const [form, setForm] = useState({
    business_name: '',
    website: '',
    description: '',
    industriesText: '',
    achievements: '',
    pricing_info: '',
    communication_style: '',
    target_client_profile: '',
    sender_name: '',
    sender_title: '',
    default_language: 'en-US',
    signature: '',
    contact_email: '',
    contact_phone: '',
  });
  const [services, setServices] = useState<ServiceItem[]>([]);
  const [caseStudies, setCaseStudies] = useState<CaseStudyItem[]>([]);
  const [portfolioLinks, setPortfolioLinks] = useState<PortfolioLinkItem[]>([]);

  useEffect(() => {
    if (!businessProfile) return;
    setForm({
      business_name: businessProfile.business_name ?? '',
      website: businessProfile.website ?? '',
      description: businessProfile.description ?? '',
      industriesText: (businessProfile.industries ?? []).join(', '),
      achievements: businessProfile.achievements ?? '',
      pricing_info: businessProfile.pricing_info ?? '',
      communication_style: businessProfile.communication_style ?? '',
      target_client_profile: businessProfile.target_client_profile ?? '',
      sender_name: businessProfile.sender_name ?? '',
      sender_title: businessProfile.sender_title ?? '',
      default_language: businessProfile.default_language ?? 'en-US',
      signature: businessProfile.signature ?? '',
      contact_email: businessProfile.contact_info?.email ?? '',
      contact_phone: businessProfile.contact_info?.phone ?? '',
    });
    setServices(businessProfile.services ?? []);
    setCaseStudies(businessProfile.case_studies ?? []);
    setPortfolioLinks(businessProfile.portfolio_links ?? []);
  }, [businessProfile]);

  const loadVersions = async () => {
    if (!user) return;
    const { data } = await supabase
      .from('business_profile_versions')
      .select('*')
      .eq('user_id', user.id)
      .order('version_number', { ascending: false })
      .limit(15);
    setVersions((data as BusinessProfileVersion[]) ?? []);
  };

  useEffect(() => {
    if (showHistory) loadVersions();
  }, [showHistory]);

  const buildPayload = (): Partial<BusinessProfile> => ({
    business_name: form.business_name.trim(),
    website: form.website.trim() || null,
    description: form.description.trim() || null,
    industries: form.industriesText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
    achievements: form.achievements.trim() || null,
    pricing_info: form.pricing_info.trim() || null,
    communication_style: form.communication_style.trim() || null,
    target_client_profile: form.target_client_profile.trim() || null,
    sender_name: form.sender_name.trim() || null,
    sender_title: form.sender_title.trim() || null,
    default_language: form.default_language || 'en-US',
    signature: form.signature.trim() || null,
    contact_info: {
      ...(form.contact_email.trim() ? { email: form.contact_email.trim() } : {}),
      ...(form.contact_phone.trim() ? { phone: form.contact_phone.trim() } : {}),
    },
    services: services.filter((s) => s.name.trim()),
    case_studies: caseStudies.filter((c) => c.title.trim()),
    portfolio_links: portfolioLinks.filter((p) => p.url.trim()),
  });

  const draftProfile = buildPayload();
  const { percentage, missingFields } = calculateBusinessProfileCompleteness(draftProfile);

  const handleSave = async () => {
    if (!user) return;
    setSaving(true);
    try {
      const payload = buildPayload();
      const { data: saved, error } = await supabase
        .from('business_profiles')
        .upsert({ user_id: user.id, ...payload }, { onConflict: 'user_id' })
        .select()
        .single();

      if (error) throw error;

      // Save version snapshot
      const { data: existingVersions } = await supabase
        .from('business_profile_versions')
        .select('version_number')
        .eq('business_profile_id', saved.id)
        .order('version_number', { ascending: false })
        .limit(1);

      const nextVer = ((existingVersions?.[0]?.version_number as number | undefined) ?? 0) + 1;
      await supabase.from('business_profile_versions').insert({
        business_profile_id: saved.id,
        user_id: user.id,
        version_number: nextVer,
        snapshot: saved,
      });

      await refreshProfile();
      if (showHistory) loadVersions();
      toast.success('Business Profile saved');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save');
    } finally {
      setSaving(false);
    }
  };

  const handleRevert = async (ver: BusinessProfileVersion) => {
    if (!user) return;
    const snap = ver.snapshot;
    setForm({
      business_name: snap.business_name ?? '',
      website: snap.website ?? '',
      description: snap.description ?? '',
      industriesText: (snap.industries ?? []).join(', '),
      achievements: snap.achievements ?? '',
      pricing_info: snap.pricing_info ?? '',
      communication_style: snap.communication_style ?? '',
      target_client_profile: snap.target_client_profile ?? '',
      sender_name: snap.sender_name ?? '',
      sender_title: snap.sender_title ?? '',
      default_language: snap.default_language ?? 'en-US',
      signature: snap.signature ?? '',
      contact_email: snap.contact_info?.email ?? '',
      contact_phone: snap.contact_info?.phone ?? '',
    });
    setServices(snap.services ?? []);
    setCaseStudies(snap.case_studies ?? []);
    setPortfolioLinks(snap.portfolio_links ?? []);
    toast.info(`Loaded version #${ver.version_number}. Click Save Changes to apply.`);
  };

  // Deterministic AI preview strictly from saved profile
  const saved = businessProfile;
  const aiPreviewText = saved?.business_name
    ? `${saved.business_name}${saved.description ? ` — ${saved.description}` : ''}${
        saved.services?.length
          ? ` Services offered: ${saved.services.map((s) => s.name).join(', ')}.`
          : ''
      }${
        saved.target_client_profile
          ? ` Ideal clients: ${saved.target_client_profile}.`
          : ''
      }${
        saved.case_studies?.length
          ? ` Verified case studies: ${saved.case_studies.map((c) => `${c.title} (${c.result})`).join('; ')}.`
          : ' No case studies saved (AI will not mention any).'
      }${
        saved.pricing_info
          ? ` Pricing notes: ${saved.pricing_info}.`
          : ' No pricing saved (AI will never invent numbers).'
      }`
    : 'Save your business name and services to see how the AI will describe your business.';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <Briefcase className="h-6 w-6 text-[var(--accent)]" />
            Business Profile
          </h1>
          <p className="text-sm text-[var(--muted)] mt-1">
            Your AI Knowledge Base. Every analysis and outreach draft is grounded strictly in what you save here.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="secondary" onClick={() => setShowHistory(!showHistory)}>
            <History className="h-4 w-4" />
            {showHistory ? 'Hide History' : 'Version History'}
          </Button>
          <Button onClick={handleSave} loading={saving}>
            <Save className="h-4 w-4" /> Save Changes
          </Button>
        </div>
      </div>

      {/* Strict Grounding Warning */}
      <div className="rounded-[14px] border border-amber-500/30 bg-amber-500/10 px-4 py-3 flex items-start gap-3 text-xs text-amber-300">
        <AlertCircle className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
        <div>
          <strong>Zero-fabrication guarantee:</strong> The AI will never cite pricing, results, achievements, or case studies that are not explicitly saved in this profile. Leave pricing blank if you prefer to quote on calls.
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          {/* Core Identity */}
          <Card>
            <CardHeader>
              <CardTitle>Company & Sender Identity</CardTitle>
              <CardDescription>Who you are and how messages are signed.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <Label htmlFor="bp-name">Business Name</Label>
                  <Input
                    id="bp-name"
                    value={form.business_name}
                    onChange={(e) => setForm({ ...form, business_name: e.target.value })}
                    placeholder="Acme Growth Studio"
                  />
                </div>
                <div>
                  <Label htmlFor="bp-web">Website</Label>
                  <Input
                    id="bp-web"
                    value={form.website}
                    onChange={(e) => setForm({ ...form, website: e.target.value })}
                    placeholder="https://acmegrowth.com"
                  />
                </div>
                <div>
                  <Label htmlFor="bp-sname">Sender Name</Label>
                  <Input
                    id="bp-sname"
                    value={form.sender_name}
                    onChange={(e) => setForm({ ...form, sender_name: e.target.value })}
                    placeholder="Alex Morgan"
                  />
                </div>
                <div>
                  <Label htmlFor="bp-stitle">Sender Title</Label>
                  <Input
                    id="bp-stitle"
                    value={form.sender_title}
                    onChange={(e) => setForm({ ...form, sender_title: e.target.value })}
                    placeholder="Founder"
                  />
                </div>
                <div>
                  <Label htmlFor="bp-email">Contact Email</Label>
                  <Input
                    id="bp-email"
                    type="email"
                    value={form.contact_email}
                    onChange={(e) => setForm({ ...form, contact_email: e.target.value })}
                    placeholder="alex@acmegrowth.com"
                  />
                </div>
                <div>
                  <Label htmlFor="bp-lang">Default Language / Locale</Label>
                  <Select
                    id="bp-lang"
                    value={form.default_language}
                    onChange={(e) => setForm({ ...form, default_language: e.target.value })}
                  >
                    <option value="en-US">English (US Business)</option>
                    <option value="en-GB">English (UK)</option>
                    <option value="es">Spanish</option>
                    <option value="fr">French</option>
                    <option value="de">German</option>
                  </Select>
                </div>
              </div>

              <div>
                <Label htmlFor="bp-desc">Business Description</Label>
                <Textarea
                  id="bp-desc"
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  placeholder="Describe your positioning, core value proposition, and what makes you credible."
                />
              </div>

              <div>
                <Label htmlFor="bp-sig">Email Signature</Label>
                <Textarea
                  id="bp-sig"
                  value={form.signature}
                  onChange={(e) => setForm({ ...form, signature: e.target.value })}
                  placeholder="Alex Morgan&#10;Founder, Acme Growth Studio"
                  className="min-h-[64px]"
                />
              </div>
            </CardContent>
          </Card>

          {/* Services */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle>Services</CardTitle>
                <CardDescription>What you sell and optional pricing notes.</CardDescription>
              </div>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() =>
                  setServices([...services, { name: '', description: '', pricing_note: '' }])
                }
              >
                <Plus className="h-4 w-4" /> Add Service
              </Button>
            </CardHeader>
            <CardContent className="space-y-3">
              {services.length === 0 && (
                <p className="text-xs text-[var(--muted)] text-center py-4 border border-dashed border-[var(--border)] rounded-[10px]">
                  No services added yet.
                </p>
              )}
              {services.map((svc, idx) => (
                <div
                  key={idx}
                  className="rounded-[12px] border border-[var(--border)] bg-[var(--bg)] p-3.5 space-y-2.5"
                >
                  <div className="flex items-center gap-2">
                    <Input
                      value={svc.name}
                      onChange={(e) => {
                        const next = [...services];
                        next[idx] = { ...next[idx], name: e.target.value };
                        setServices(next);
                      }}
                      placeholder="Service Name"
                      className="flex-1"
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label="Remove service"
                      onClick={() => setServices(services.filter((_, i) => i !== idx))}
                    >
                      <Trash2 className="h-4 w-4 text-[var(--danger)]" />
                    </Button>
                  </div>
                  <Textarea
                    value={svc.description}
                    onChange={(e) => {
                      const next = [...services];
                      next[idx] = { ...next[idx], description: e.target.value };
                      setServices(next);
                    }}
                    placeholder="Service description & deliverable"
                    className="min-h-[60px]"
                  />
                  <Input
                    value={svc.pricing_note ?? ''}
                    onChange={(e) => {
                      const next = [...services];
                      next[idx] = { ...next[idx], pricing_note: e.target.value };
                      setServices(next);
                    }}
                    placeholder="Pricing note (optional)"
                  />
                </div>
              ))}
            </CardContent>
          </Card>

          {/* Positioning, Pricing & Proof */}
          <Card>
            <CardHeader>
              <CardTitle>Positioning, Pricing & Proof</CardTitle>
              <CardDescription>Only verified achievements and case studies belong here.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <Label htmlFor="bp-ind">Target Industries (comma-separated)</Label>
                <Input
                  id="bp-ind"
                  value={form.industriesText}
                  onChange={(e) => setForm({ ...form, industriesText: e.target.value })}
                  placeholder="SaaS, Consumer Apps, E-commerce"
                />
              </div>
              <div>
                <Label htmlFor="bp-target">Target Client Profile</Label>
                <Textarea
                  id="bp-target"
                  value={form.target_client_profile}
                  onChange={(e) => setForm({ ...form, target_client_profile: e.target.value })}
                  placeholder="Describe your ideal client company size, stage, and buyer persona."
                />
              </div>
              <div>
                <Label htmlFor="bp-style">Communication Style</Label>
                <Textarea
                  id="bp-style"
                  value={form.communication_style}
                  onChange={(e) => setForm({ ...form, communication_style: e.target.value })}
                  placeholder="Direct, conversational, zero fluff, peer-to-peer."
                />
              </div>
              <div>
                <Label htmlFor="bp-pricing">General Pricing Info</Label>
                <Textarea
                  id="bp-pricing"
                  value={form.pricing_info}
                  onChange={(e) => setForm({ ...form, pricing_info: e.target.value })}
                  placeholder="Optional. If blank, AI will never quote numbers and will offer a discovery call instead."
                />
              </div>
              <div>
                <Label htmlFor="bp-ach">Verified Achievements</Label>
                <Textarea
                  id="bp-ach"
                  value={form.achievements}
                  onChange={(e) => setForm({ ...form, achievements: e.target.value })}
                  placeholder="Only real, verifiable milestones."
                />
              </div>
            </CardContent>
          </Card>

          {/* Case Studies */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle>Case Studies</CardTitle>
                <CardDescription>Real client results the AI is allowed to reference.</CardDescription>
              </div>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() =>
                  setCaseStudies([...caseStudies, { title: '', summary: '', result: '', link: '' }])
                }
              >
                <Plus className="h-4 w-4" /> Add Case Study
              </Button>
            </CardHeader>
            <CardContent className="space-y-3">
              {caseStudies.length === 0 && (
                <p className="text-xs text-[var(--muted)] text-center py-4 border border-dashed border-[var(--border)] rounded-[10px]">
                  No case studies added.
                </p>
              )}
              {caseStudies.map((cs, idx) => (
                <div
                  key={idx}
                  className="rounded-[12px] border border-[var(--border)] bg-[var(--bg)] p-3.5 space-y-2.5"
                >
                  <div className="flex items-center gap-2">
                    <Input
                      value={cs.title}
                      onChange={(e) => {
                        const next = [...caseStudies];
                        next[idx] = { ...next[idx], title: e.target.value };
                        setCaseStudies(next);
                      }}
                      placeholder="Client / Case Study Title"
                      className="flex-1"
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label="Remove case study"
                      onClick={() => setCaseStudies(caseStudies.filter((_, i) => i !== idx))}
                    >
                      <Trash2 className="h-4 w-4 text-[var(--danger)]" />
                    </Button>
                  </div>
                  <Input
                    value={cs.result}
                    onChange={(e) => {
                      const next = [...caseStudies];
                      next[idx] = { ...next[idx], result: e.target.value };
                      setCaseStudies(next);
                    }}
                    placeholder="Measured result (e.g. +34% qualified demos in 60 days)"
                  />
                  <Textarea
                    value={cs.summary}
                    onChange={(e) => {
                      const next = [...caseStudies];
                      next[idx] = { ...next[idx], summary: e.target.value };
                      setCaseStudies(next);
                    }}
                    placeholder="What you did"
                    className="min-h-[60px]"
                  />
                  <Input
                    value={cs.link ?? ''}
                    onChange={(e) => {
                      const next = [...caseStudies];
                      next[idx] = { ...next[idx], link: e.target.value };
                      setCaseStudies(next);
                    }}
                    placeholder="Optional URL"
                  />
                </div>
              ))}
            </CardContent>
          </Card>

          {/* Portfolio Links */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle>Portfolio Links</CardTitle>
                <CardDescription>Links to decks, samples, or work.</CardDescription>
              </div>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setPortfolioLinks([...portfolioLinks, { label: '', url: '' }])}
              >
                <Plus className="h-4 w-4" /> Add Link
              </Button>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {portfolioLinks.map((pl, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <Input
                    value={pl.label}
                    onChange={(e) => {
                      const next = [...portfolioLinks];
                      next[idx] = { ...next[idx], label: e.target.value };
                      setPortfolioLinks(next);
                    }}
                    placeholder="Label"
                    className="w-40"
                  />
                  <Input
                    value={pl.url}
                    onChange={(e) => {
                      const next = [...portfolioLinks];
                      next[idx] = { ...next[idx], url: e.target.value };
                      setPortfolioLinks(next);
                    }}
                    placeholder="https://..."
                    className="flex-1"
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label="Remove portfolio link"
                    onClick={() => setPortfolioLinks(portfolioLinks.filter((_, i) => i !== idx))}
                  >
                    <Trash2 className="h-4 w-4 text-[var(--danger)]" />
                  </Button>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>

        {/* Right Column: Completeness + AI Preview + Version History */}
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Profile Completeness</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-mono text-2xl font-bold text-[var(--accent)]">
                  {percentage}%
                </span>
                <Badge
                  className={
                    percentage >= 60
                      ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                      : 'bg-amber-500/15 text-amber-400 border-amber-500/30'
                  }
                >
                  {percentage >= 60 ? 'AI Ready' : 'Needs Details'}
                </Badge>
              </div>
              <div className="h-2 rounded-full bg-[var(--elevated)] overflow-hidden">
                <div
                  className="h-full bg-[var(--accent)] transition-all duration-300"
                  style={{ width: `${percentage}%` }}
                />
              </div>
              {missingFields.length > 0 && (
                <div className="pt-2">
                  <p className="text-xs font-medium text-[var(--muted)] mb-1.5">Missing:</p>
                  <ul className="space-y-1 text-xs text-[var(--muted)]">
                    {missingFields.map((f) => (
                      <li key={f}>• {f}</li>
                    ))}
                  </ul>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-[var(--accent)]" />
                AI Preview
              </CardTitle>
              <CardDescription>
                Here is how the AI will describe your business (from saved profile only).
              </CardDescription>
            </CardHeader>
            <CardContent>
              <p className="text-xs leading-relaxed text-[var(--text)]/90 bg-[var(--bg)] border border-[var(--border)] rounded-[10px] p-3.5">
                {aiPreviewText}
              </p>
            </CardContent>
          </Card>

          {showHistory && (
            <Card>
              <CardHeader>
                <CardTitle>Version History</CardTitle>
                <CardDescription>Revert to an earlier saved snapshot.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-2 max-h-80 overflow-y-auto">
                {versions.length === 0 ? (
                  <p className="text-xs text-[var(--muted)]">No saved versions yet.</p>
                ) : (
                  versions.map((v) => (
                    <div
                      key={v.id}
                      className="flex items-center justify-between gap-2 rounded-[10px] border border-[var(--border)] bg-[var(--bg)] px-3 py-2"
                    >
                      <div>
                        <p className="text-xs font-medium font-mono">v{v.version_number}</p>
                        <p className="text-[11px] text-[var(--muted)]">
                          {new Date(v.created_at).toLocaleString()}
                        </p>
                      </div>
                      <Button size="sm" variant="ghost" onClick={() => handleRevert(v)}>
                        <RotateCcw className="h-3.5 w-3.5" /> Load
                      </Button>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
