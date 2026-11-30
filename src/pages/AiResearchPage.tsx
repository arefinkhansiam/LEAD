import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Sparkles,
  ClipboardPaste,
  CheckCircle2,
  AlertTriangle,
  RotateCcw,
  Save,
  X,
  Plus,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import { invokeEdgeFunction } from '@/lib/supabase';
import {
  createLeadWithRelations,
  findDuplicateCompanies,
  mergeLeadIntoExisting,
  type DuplicateMatch,
  type NewContactInput,
  type NewLeadInput,
} from '@/lib/leads';
import type { ProvenanceState } from '@/types/database';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card';
import { Input, Label, Textarea } from '@/components/ui/Input';
import { ProvenanceBadge } from '@/components/ui/Badge';
import { DuplicateCompareModal } from '@/components/leads/DuplicateCompareModal';

interface ExtractedLeadPayload {
  company: {
    name: string;
    website: string | null;
    industry: string | null;
    country: string | null;
    company_size: string | null;
    description: string | null;
    linkedin_url: string | null;
    instagram_url: string | null;
    facebook_url: string | null;
    x_url: string | null;
    youtube_url: string | null;
    services_offered: string | null;
    products_sold: string | null;
    marketing_strategy: string | null;
    existing_creator_campaigns: string | null;
    lead_source: string | null;
  };
  contacts: Array<{
    full_name: string | null;
    job_title: string | null;
    email: string | null;
    phone: string | null;
    linkedin_url: string | null;
    instagram_url: string | null;
    telegram: string | null;
    whatsapp: string | null;
  }>;
  inferred_needs: string[];
  collaboration_opportunities: string[];
  missing_fields: string[];
  field_confidence: Record<string, 'high' | 'medium' | 'low'>;
  evidence: Record<string, string>;
}

const DRAFT_STORAGE_KEY = 'leadflow_ai_research_draft';
const MAX_CHARS = 20000;

const MISSING_FIELD_HINTS: Record<string, string> = {
  website: 'Search company name on Google to verify official domain.',
  email: 'Check company Contact/About page or LinkedIn.',
  phone: 'Check website footer or Google Business profile.',
  linkedin_url: 'Search company on LinkedIn.',
  industry: 'Check LinkedIn company overview.',
  country: 'Check website footer, Impressum, or LinkedIn HQ.',
  contacts: 'Find a marketing or founder contact on LinkedIn.',
};

export function AiResearchPage({ embedded = false }: { embedded?: boolean }) {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [rawText, setRawText] = useState<string>(() => localStorage.getItem(DRAFT_STORAGE_KEY) ?? '');
  const [extracting, setExtracting] = useState(false);
  const [extractedLeads, setExtractedLeads] = useState<ExtractedLeadPayload[]>([]);
  const [activeIdx, setActiveIdx] = useState(0);
  const [acceptedInferences, setAcceptedInferences] = useState<Record<number, boolean>>({});
  const [saving, setSaving] = useState(false);

  const [dupMatches, setDupMatches] = useState<DuplicateMatch[]>([]);
  const [pendingSaveMode, setPendingSaveMode] = useState<'save' | 'analyze' | null>(null);

  useEffect(() => {
    localStorage.setItem(DRAFT_STORAGE_KEY, rawText);
  }, [rawText]);

  const activeLead = extractedLeads[activeIdx] ?? null;

  const handlePasteClipboard = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) {
        setRawText((prev) => (prev ? `${prev}\n\n${text}` : text).slice(0, MAX_CHARS));
        toast.success('Pasted from clipboard');
      }
    } catch {
      toast.error('Clipboard access denied. Paste with Ctrl+V.');
    }
  };

  const handleExtract = async () => {
    if (rawText.trim().length < 10) {
      toast.error('Paste at least a few lines of research text first.');
      return;
    }
    setExtracting(true);
    try {
      const res = await invokeEdgeFunction<{ raw_text: string }, { leads: ExtractedLeadPayload[] }>(
        'ai-extract-lead',
        { raw_text: rawText }
      );
      if (!res.leads || res.leads.length === 0) {
        throw new Error('No companies could be extracted.');
      }
      setExtractedLeads(res.leads);
      setActiveIdx(0);
      setAcceptedInferences({});
      toast.success(`Extracted ${res.leads.length} lead${res.leads.length > 1 ? 's' : ''}. Review before saving.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Extraction failed');
    } finally {
      setExtracting(false);
    }
  };

  const updateActiveCompanyField = (field: keyof ExtractedLeadPayload['company'], value: string) => {
    setExtractedLeads((prev) =>
      prev.map((item, idx) =>
        idx === activeIdx
          ? { ...item, company: { ...item.company, [field]: value || null } }
          : item
      )
    );
  };

  const updateActiveContact = (
    cIdx: number,
    field: keyof ExtractedLeadPayload['contacts'][number],
    value: string
  ) => {
    setExtractedLeads((prev) =>
      prev.map((item, idx) => {
        if (idx !== activeIdx) return item;
        const contacts = [...item.contacts];
        contacts[cIdx] = { ...contacts[cIdx], [field]: value || null };
        return { ...item, contacts };
      })
    );
  };

  const buildNewLeadInput = (lead: ExtractedLeadPayload, idx: number): NewLeadInput => {
    const provenance: Record<string, ProvenanceState> = {};
    for (const [k, v] of Object.entries(lead.company)) {
      if (v) {
        provenance[k] = lead.evidence[k] ? 'verified' : 'assumed';
      } else {
        provenance[k] = 'missing';
      }
    }

    const inferenceNotes = [
      lead.inferred_needs.length ? `AI Inferred Needs:\n- ${lead.inferred_needs.join('\n- ')}` : '',
      lead.collaboration_opportunities.length
        ? `AI Collaboration Ideas:\n- ${lead.collaboration_opportunities.join('\n- ')}`
        : '',
    ]
      .filter(Boolean)
      .join('\n\n');

    const contacts: NewContactInput[] = lead.contacts
      .filter((c) => c.full_name?.trim())
      .map((c, cIdx) => ({
        full_name: c.full_name!.trim(),
        job_title: c.job_title,
        email: c.email,
        phone: c.phone,
        linkedin_url: c.linkedin_url,
        instagram_url: c.instagram_url,
        telegram: c.telegram,
        whatsapp: c.whatsapp,
        is_primary: cIdx === 0,
      }));

    return {
      name: lead.company.name || 'Unnamed Company',
      website: lead.company.website,
      industry: lead.company.industry,
      country: lead.company.country,
      company_size: lead.company.company_size,
      description: lead.company.description,
      linkedin_url: lead.company.linkedin_url,
      instagram_url: lead.company.instagram_url,
      facebook_url: lead.company.facebook_url,
      x_url: lead.company.x_url,
      youtube_url: lead.company.youtube_url,
      services_offered: lead.company.services_offered,
      products_sold: lead.company.products_sold,
      marketing_strategy: lead.company.marketing_strategy,
      existing_creator_campaigns: lead.company.existing_creator_campaigns,
      lead_source: lead.company.lead_source || 'AI Research',
      potential_requirements: acceptedInferences[idx] ? lead.inferred_needs.join('; ') : null,
      collaboration_opportunities: acceptedInferences[idx]
        ? lead.collaboration_opportunities.join('; ')
        : null,
      notes: inferenceNotes || null,
      raw_research_input: rawText,
      field_provenance: provenance,
      contacts,
    };
  };

  const executeSave = async (mode: 'save' | 'analyze', skipDupCheck = false) => {
    if (!user || !activeLead) return;
    if (!activeLead.company.name?.trim()) {
      toast.error('Company name is required.');
      return;
    }

    const input = buildNewLeadInput(activeLead, activeIdx);

    if (!skipDupCheck) {
      const emails = (input.contacts ?? []).map((c) => c.email ?? '').filter(Boolean);
      const matches = await findDuplicateCompanies(user.id, {
        name: input.name,
        website: input.website,
        emails,
      });
      if (matches.length > 0) {
        setDupMatches(matches);
        setPendingSaveMode(mode);
        return;
      }
    }

    setSaving(true);
    try {
      const created = await createLeadWithRelations(user.id, input);
      if (mode === 'analyze') {
        toast.info('Lead saved. Running AI analysis...');
        await invokeEdgeFunction('ai-analyze-company', { company_id: created.id });
      }
      toast.success(`Saved "${created.name}"`);

      if (extractedLeads.length > 1) {
        const remaining = extractedLeads.filter((_, i) => i !== activeIdx);
        setExtractedLeads(remaining);
        setActiveIdx(0);
      } else {
        localStorage.removeItem(DRAFT_STORAGE_KEY);
        navigate(`/leads/${created.id}`);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save lead');
    } finally {
      setSaving(false);
    }
  };

  const handleMergeDuplicate = async (existingId: string) => {
    if (!user || !activeLead) return;
    const match = dupMatches.find((m) => m.company.id === existingId);
    if (!match) return;
    setSaving(true);
    try {
      const merged = await mergeLeadIntoExisting(
        user.id,
        match.company,
        buildNewLeadInput(activeLead, activeIdx)
      );
      if (pendingSaveMode === 'analyze') {
        await invokeEdgeFunction('ai-analyze-company', { company_id: merged.id });
      }
      setDupMatches([]);
      setPendingSaveMode(null);
      localStorage.removeItem(DRAFT_STORAGE_KEY);
      toast.success(`Merged into "${merged.name}"`);
      navigate(`/leads/${merged.id}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Merge failed');
    } finally {
      setSaving(false);
    }
  };

  // Highlight evidence snippets inside rawText
  const highlightedSegments = useMemo(() => {
    if (!activeLead) return [{ text: rawText, highlighted: false }];
    const snippets = Object.values(activeLead.evidence)
      .filter((s) => s && s.trim().length > 2)
      .sort((a, b) => b.length - a.length);

    if (snippets.length === 0) return [{ text: rawText, highlighted: false }];

    const escaped = snippets.map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    const regex = new RegExp(`(${escaped.join('|')})`, 'gi');
    const parts = rawText.split(regex);
    return parts.map((part) => ({
      text: part,
      highlighted: snippets.some((s) => s.toLowerCase() === part.toLowerCase()),
    }));
  }, [rawText, activeLead]);

  const getFieldProvenance = (field: string, value: string | null | undefined): ProvenanceState => {
    if (!value) return 'missing';
    if (activeLead?.evidence[field]) return 'verified';
    return 'assumed';
  };

  return (
    <div className="space-y-6">
      {!embedded && (
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <Sparkles className="h-6 w-6 text-[var(--accent)]" />
            AI Research Input
          </h1>
          <p className="text-sm text-[var(--muted)] mt-1">
            Paste messy notes, website copy, LinkedIn bios, or multiple companies. Review every extracted field before saving.
          </p>
        </div>
      )}

      {extractedLeads.length === 0 ? (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-4">
            <div>
              <CardTitle>AI Research Input</CardTitle>
              <CardDescription>
                Supports up to {MAX_CHARS.toLocaleString()} characters. Drafts auto-save locally.
              </CardDescription>
            </div>
            <Button type="button" variant="secondary" size="sm" onClick={handlePasteClipboard}>
              <ClipboardPaste className="h-4 w-4" /> Paste from Clipboard
            </Button>
          </CardHeader>
          <CardContent className="space-y-4">
            <Textarea
              value={rawText}
              onChange={(e) => setRawText(e.target.value.slice(0, MAX_CHARS))}
              placeholder={`Example:\nApex Creator Studio (https://apexcreator.io) - Austin, TX\nB2B podcast & YouTube production agency, ~25 people.\nHead of Growth: Maya Lin (maya@apexcreator.io, linkedin.com/in/mayalin)\nCurrently running LinkedIn ads and weekly newsletters, no TikTok clipping yet.`}
              className="min-h-[260px] font-sans leading-relaxed"
            />
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="text-xs font-mono text-[var(--muted)]">
                {rawText.length.toLocaleString()} / {MAX_CHARS.toLocaleString()} chars
              </span>
              <div className="flex items-center gap-2">
                {rawText && (
                  <Button type="button" variant="ghost" onClick={() => setRawText('')}>
                    Clear
                  </Button>
                )}
                <Button type="button" onClick={handleExtract} loading={extracting}>
                  <Sparkles className="h-4 w-4" /> Extract with AI
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          {/* Multi-lead switcher if multiple companies detected */}
          {extractedLeads.length > 1 && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-[var(--muted)]">Extracted Companies:</span>
              {extractedLeads.map((item, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setActiveIdx(idx)}
                  className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors cursor-pointer ${
                    idx === activeIdx
                      ? 'bg-[var(--accent)]/15 text-[var(--accent)] border-[var(--accent)]/40'
                      : 'bg-[var(--surface)] text-[var(--muted)] border-[var(--border)]'
                  }`}
                >
                  {item.company.name || `Company #${idx + 1}`}
                </button>
              ))}
            </div>
          )}

          {/* Review Action Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-[var(--border)] bg-[var(--surface)] px-4 py-3">
            <div className="text-xs text-[var(--muted)]">
              Nothing is saved yet. Verify extracted facts before saving.
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setExtractedLeads([])}
                disabled={saving}
              >
                <X className="h-4 w-4" /> Cancel
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={handleExtract}
                loading={extracting}
                disabled={saving}
              >
                <RotateCcw className="h-4 w-4" /> Re-extract
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => executeSave('save')}
                loading={saving}
              >
                <Save className="h-4 w-4" /> Save Lead
              </Button>
              <Button type="button" size="sm" onClick={() => executeSave('analyze')} loading={saving}>
                <Sparkles className="h-4 w-4" /> Save & Analyze
              </Button>
            </div>
          </div>

          {activeLead && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Left: Original Text with Evidence Highlights + Missing Checklist */}
              <div className="lg:col-span-5 space-y-4">
                <Card>
                  <CardHeader>
                    <CardTitle className="text-sm">Original Research (Evidence Highlighted)</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="text-xs leading-relaxed whitespace-pre-wrap max-h-[420px] overflow-y-auto rounded-[10px] bg-[var(--bg)] border border-[var(--border)] p-3.5">
                      {highlightedSegments.map((seg, i) =>
                        seg.highlighted ? (
                          <mark
                            key={i}
                            className="bg-[var(--accent)]/25 text-[var(--text)] rounded px-0.5"
                          >
                            {seg.text}
                          </mark>
                        ) : (
                          <span key={i}>{seg.text}</span>
                        )
                      )}
                    </div>
                  </CardContent>
                </Card>

                {/* Missing Information Checklist */}
                <Card>
                  <CardHeader>
                    <CardTitle className="text-sm flex items-center gap-2">
                      <AlertTriangle className="h-4 w-4 text-amber-400" />
                      Missing Information ({activeLead.missing_fields.length})
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-2">
                    {activeLead.missing_fields.length === 0 ? (
                      <p className="text-xs text-emerald-400 flex items-center gap-1.5">
                        <CheckCircle2 className="h-4 w-4" /> All core fields found!
                      </p>
                    ) : (
                      activeLead.missing_fields.map((field) => (
                        <div
                          key={field}
                          className="rounded-[10px] border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs"
                        >
                          <span className="font-mono font-medium text-[var(--text)]">{field}</span>
                          <p className="text-[var(--muted)] mt-0.5">
                            {MISSING_FIELD_HINTS[field] ?? `Look up ${field} on the company website or LinkedIn.`}
                          </p>
                        </div>
                      ))
                    )}
                  </CardContent>
                </Card>

                {/* Inferred Needs & Ideas (not saved as facts unless accepted) */}
                {(activeLead.inferred_needs.length > 0 ||
                  activeLead.collaboration_opportunities.length > 0) && (
                  <Card>
                    <CardHeader>
                      <CardTitle className="text-sm">AI Inferences (Not Saved as Facts)</CardTitle>
                      <CardDescription>
                        Stored in notes/assumptions unless you accept them into requirement fields.
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-3 text-xs">
                      {activeLead.inferred_needs.length > 0 && (
                        <div>
                          <p className="font-medium text-amber-400 mb-1">Inferred Needs:</p>
                          <ul className="space-y-1 text-[var(--muted)]">
                            {activeLead.inferred_needs.map((n, i) => (
                              <li key={i}>• {n}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                      {activeLead.collaboration_opportunities.length > 0 && (
                        <div>
                          <p className="font-medium text-amber-400 mb-1">Collaboration Ideas:</p>
                          <ul className="space-y-1 text-[var(--muted)]">
                            {activeLead.collaboration_opportunities.map((n, i) => (
                              <li key={i}>• {n}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                      <label className="flex items-center gap-2 pt-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(acceptedInferences[activeIdx])}
                          onChange={(e) =>
                            setAcceptedInferences({
                              ...acceptedInferences,
                              [activeIdx]: e.target.checked,
                            })
                          }
                          className="accent-[var(--accent)]"
                        />
                        <span>Accept inferences into lead requirement fields</span>
                      </label>
                    </CardContent>
                  </Card>
                )}
              </div>

              {/* Right: Editable Pre-filled Form */}
              <div className="lg:col-span-7 space-y-4">
                <Card>
                  <CardHeader>
                    <CardTitle className="text-sm">Extracted Company Fields</CardTitle>
                  </CardHeader>
                  <CardContent className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    {(
                      [
                        ['name', 'Company Name *'],
                        ['website', 'Website'],
                        ['industry', 'Industry'],
                        ['country', 'Country'],
                        ['company_size', 'Company Size'],
                        ['linkedin_url', 'LinkedIn URL'],
                        ['instagram_url', 'Instagram URL'],
                        ['lead_source', 'Lead Source'],
                      ] as const
                    ).map(([field, label]) => {
                      const val = activeLead.company[field] ?? '';
                      const prov = getFieldProvenance(field, val);
                      return (
                        <div key={field}>
                          <div className="flex items-center justify-between mb-1">
                            <Label className="mb-0">{label}</Label>
                            <ProvenanceBadge state={prov} />
                          </div>
                          <Input
                            value={val}
                            onChange={(e) => updateActiveCompanyField(field, e.target.value)}
                            className={prov === 'missing' ? 'border-red-500/40' : ''}
                          />
                        </div>
                      );
                    })}

                    <div className="sm:col-span-2">
                      <div className="flex items-center justify-between mb-1">
                        <Label className="mb-0">Description</Label>
                        <ProvenanceBadge
                          state={getFieldProvenance('description', activeLead.company.description)}
                        />
                      </div>
                      <Textarea
                        value={activeLead.company.description ?? ''}
                        onChange={(e) => updateActiveCompanyField('description', e.target.value)}
                        className={
                          getFieldProvenance('description', activeLead.company.description) === 'missing'
                            ? 'border-red-500/40'
                            : ''
                        }
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <div className="flex items-center justify-between mb-1">
                        <Label className="mb-0">Marketing Strategy</Label>
                        <ProvenanceBadge
                          state={getFieldProvenance(
                            'marketing_strategy',
                            activeLead.company.marketing_strategy
                          )}
                        />
                      </div>
                      <Textarea
                        value={activeLead.company.marketing_strategy ?? ''}
                        onChange={(e) =>
                          updateActiveCompanyField('marketing_strategy', e.target.value)
                        }
                        className="min-h-[64px]"
                      />
                    </div>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader className="flex flex-row items-center justify-between">
                    <CardTitle className="text-sm">Extracted Contacts</CardTitle>
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() =>
                        setExtractedLeads((prev) =>
                          prev.map((item, idx) =>
                            idx === activeIdx
                              ? {
                                  ...item,
                                  contacts: [
                                    ...item.contacts,
                                    {
                                      full_name: '',
                                      job_title: null,
                                      email: null,
                                      phone: null,
                                      linkedin_url: null,
                                      instagram_url: null,
                                      telegram: null,
                                      whatsapp: null,
                                    },
                                  ],
                                }
                              : item
                          )
                        )
                      }
                    >
                      <Plus className="h-3.5 w-3.5" /> Add Contact
                    </Button>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    {activeLead.contacts.length === 0 && (
                      <p className="text-xs text-[var(--muted)]">
                        No contacts found in pasted text. Add one manually if needed.
                      </p>
                    )}
                    {activeLead.contacts.map((c, cIdx) => (
                      <div
                        key={cIdx}
                        className="rounded-[12px] border border-[var(--border)] bg-[var(--bg)] p-3 space-y-2.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-medium text-[var(--muted)]">
                            Contact #{cIdx + 1}
                          </span>
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            aria-label="Remove contact"
                            onClick={() =>
                              setExtractedLeads((prev) =>
                                prev.map((item, idx) =>
                                  idx === activeIdx
                                    ? {
                                        ...item,
                                        contacts: item.contacts.filter((_, i) => i !== cIdx),
                                      }
                                    : item
                                )
                              )
                            }
                          >
                            <Trash2 className="h-3.5 w-3.5 text-[var(--danger)]" />
                          </Button>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <Input
                            placeholder="Full Name"
                            value={c.full_name ?? ''}
                            onChange={(e) => updateActiveContact(cIdx, 'full_name', e.target.value)}
                          />
                          <Input
                            placeholder="Job Title"
                            value={c.job_title ?? ''}
                            onChange={(e) => updateActiveContact(cIdx, 'job_title', e.target.value)}
                          />
                          <Input
                            placeholder="Email"
                            value={c.email ?? ''}
                            onChange={(e) => updateActiveContact(cIdx, 'email', e.target.value)}
                          />
                          <Input
                            placeholder="Phone"
                            value={c.phone ?? ''}
                            onChange={(e) => updateActiveContact(cIdx, 'phone', e.target.value)}
                          />
                          <Input
                            placeholder="LinkedIn URL"
                            value={c.linkedin_url ?? ''}
                            onChange={(e) => updateActiveContact(cIdx, 'linkedin_url', e.target.value)}
                          />
                          <Input
                            placeholder="Telegram / WhatsApp"
                            value={c.telegram ?? c.whatsapp ?? ''}
                            onChange={(e) => updateActiveContact(cIdx, 'telegram', e.target.value)}
                          />
                        </div>
                      </div>
                    ))}
                  </CardContent>
                </Card>
              </div>
            </div>
          )}
        </div>
      )}

      {activeLead && (
        <DuplicateCompareModal
          open={dupMatches.length > 0}
          onClose={() => {
            setDupMatches([]);
            setPendingSaveMode(null);
          }}
          matches={dupMatches}
          incoming={buildNewLeadInput(activeLead, activeIdx)}
          onMerge={handleMergeDuplicate}
          onKeepBoth={() => {
            const mode = pendingSaveMode ?? 'save';
            setDupMatches([]);
            setPendingSaveMode(null);
            executeSave(mode, true);
          }}
          loading={saving}
        />
      )}
    </div>
  );
}
