import { useState } from 'react';
import { Sparkles, Check, Plus, Trash2, ArrowRight, ArrowLeft } from 'lucide-react';
import { toast } from 'sonner';
import { AGENCY_PRESETS } from '@/lib/constants';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/contexts/AuthContext';
import type { ServiceItem } from '@/types/database';
import { Button } from '@/components/ui/Button';
import { Input, Label, Textarea } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';

export function OnboardingWizard({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { user, businessProfile, refreshProfile } = useAuth();
  const [step, setStep] = useState(1);
  const [saving, setSaving] = useState(false);

  const [presetId, setPresetId] = useState<string>(businessProfile?.preset_type ?? '');
  const [businessName, setBusinessName] = useState(businessProfile?.business_name ?? '');
  const [website, setWebsite] = useState(businessProfile?.website ?? '');
  const [description, setDescription] = useState(businessProfile?.description ?? '');
  const [senderName, setSenderName] = useState(businessProfile?.sender_name ?? '');
  const [senderTitle, setSenderTitle] = useState(businessProfile?.sender_title ?? '');

  const [services, setServices] = useState<ServiceItem[]>(
    businessProfile?.services?.length ? businessProfile.services : []
  );
  const [pricingInfo, setPricingInfo] = useState(businessProfile?.pricing_info ?? '');

  const [communicationStyle, setCommunicationStyle] = useState(
    businessProfile?.communication_style ?? ''
  );
  const [targetClientProfile, setTargetClientProfile] = useState(
    businessProfile?.target_client_profile ?? ''
  );
  const [industriesText, setIndustriesText] = useState(
    (businessProfile?.industries ?? []).join(', ')
  );

  const selectedPreset = AGENCY_PRESETS.find((p) => p.id === presetId);

  const applyPresetHints = (id: string) => {
    setPresetId(id);
    const preset = AGENCY_PRESETS.find((p) => p.id === id);
    if (!preset) return;
    // Only pre-fill empty fields; user reviews and edits before saving
    if (services.length === 0) {
      setServices(preset.hintServices.map((s) => ({ ...s })));
    }
    if (!communicationStyle.trim()) {
      setCommunicationStyle(preset.hintCommunicationStyle);
    }
    if (!targetClientProfile.trim()) {
      setTargetClientProfile(preset.hintTargetClient);
    }
    if (!industriesText.trim()) {
      setIndustriesText(preset.hintIndustries.join(', '));
    }
    toast.info(`Loaded editable examples for "${preset.label}". Customize before saving.`);
  };

  const handleSkip = async () => {
    if (!user) return;
    await supabase
      .from('profiles')
      .update({ onboarding_completed: true })
      .eq('user_id', user.id);
    await refreshProfile();
    onClose();
  };

  const handleFinish = async () => {
    if (!user) return;
    setSaving(true);
    try {
      const industries = industriesText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

      const { error: bpError } = await supabase
        .from('business_profiles')
        .upsert(
          {
            user_id: user.id,
            business_name: businessName.trim(),
            website: website.trim() || null,
            description: description.trim() || null,
            sender_name: senderName.trim() || null,
            sender_title: senderTitle.trim() || null,
            services: services.filter((s) => s.name.trim()),
            pricing_info: pricingInfo.trim() || null,
            communication_style: communicationStyle.trim() || null,
            target_client_profile: targetClientProfile.trim() || null,
            industries,
            preset_type: presetId || null,
          },
          { onConflict: 'user_id' }
        );
      if (bpError) throw bpError;

      const { error: profError } = await supabase
        .from('profiles')
        .update({ onboarding_completed: true })
        .eq('user_id', user.id);
      if (profError) throw profError;

      await refreshProfile();
      toast.success('Business Profile saved! AI is ready.');
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save profile');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={handleSkip}
      title="Set up your Business Profile"
      description={`Step ${step} of 3 — The AI only uses facts saved here when drafting outreach.`}
      maxWidth="max-w-2xl"
    >
      <div className="space-y-5">
        {/* Progress bar */}
        <div className="flex gap-2">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className={`h-1.5 flex-1 rounded-full transition-colors ${
                n <= step ? 'bg-[var(--accent)]' : 'bg-[var(--elevated)]'
              }`}
            />
          ))}
        </div>

        {step === 1 && (
          <div className="space-y-4">
            <div>
              <Label>Optional Preset (pre-fills editable hints only)</Label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {AGENCY_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => applyPresetHints(preset.id)}
                    className={`text-left rounded-[12px] border p-3 transition-colors cursor-pointer ${
                      presetId === preset.id
                        ? 'border-[var(--accent)] bg-[var(--accent)]/10'
                        : 'border-[var(--border)] bg-[var(--bg)] hover:border-[var(--muted)]'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-medium">{preset.label}</span>
                      {presetId === preset.id && <Check className="h-4 w-4 text-[var(--accent)]" />}
                    </div>
                    <p className="text-xs text-[var(--muted)] mt-1">{preset.description}</p>
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <Label htmlFor="ob-bname">Business Name</Label>
                <Input
                  id="ob-bname"
                  value={businessName}
                  onChange={(e) => setBusinessName(e.target.value)}
                  placeholder="Acme Growth Studio"
                />
              </div>
              <div>
                <Label htmlFor="ob-web">Website</Label>
                <Input
                  id="ob-web"
                  value={website}
                  onChange={(e) => setWebsite(e.target.value)}
                  placeholder="https://acmegrowth.com"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <Label htmlFor="ob-sname">Your Name (Sender)</Label>
                <Input
                  id="ob-sname"
                  value={senderName}
                  onChange={(e) => setSenderName(e.target.value)}
                  placeholder="Alex Morgan"
                />
              </div>
              <div>
                <Label htmlFor="ob-stitle">Your Title</Label>
                <Input
                  id="ob-stitle"
                  value={senderTitle}
                  onChange={(e) => setSenderTitle(e.target.value)}
                  placeholder="Founder"
                />
              </div>
            </div>

            <div>
              <Label htmlFor="ob-desc">What your business does</Label>
              <Textarea
                id="ob-desc"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="We help B2B SaaS teams..."
              />
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <Label className="mb-0">Services You Offer</Label>
                <p className="text-xs text-[var(--muted)]">
                  The AI matches leads to these services.
                </p>
              </div>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setServices([...services, { name: '', description: '', pricing_note: '' }])}
              >
                <Plus className="h-3.5 w-3.5" /> Add Service
              </Button>
            </div>

            <div className="space-y-3 max-h-60 overflow-y-auto pr-1">
              {services.length === 0 && (
                <p className="text-xs text-[var(--muted)] border border-dashed border-[var(--border)] rounded-[10px] p-4 text-center">
                  No services added yet. Click "Add Service" to define what you sell.
                </p>
              )}
              {services.map((svc, idx) => (
                <div
                  key={idx}
                  className="rounded-[12px] border border-[var(--border)] bg-[var(--bg)] p-3 space-y-2"
                >
                  <div className="flex items-center gap-2">
                    <Input
                      value={svc.name}
                      onChange={(e) => {
                        const copy = [...services];
                        copy[idx] = { ...copy[idx], name: e.target.value };
                        setServices(copy);
                      }}
                      placeholder="Service name"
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
                  <Input
                    value={svc.description}
                    onChange={(e) => {
                      const copy = [...services];
                      copy[idx] = { ...copy[idx], description: e.target.value };
                      setServices(copy);
                    }}
                    placeholder="Short description of the outcome"
                  />
                  <Input
                    value={svc.pricing_note ?? ''}
                    onChange={(e) => {
                      const copy = [...services];
                      copy[idx] = { ...copy[idx], pricing_note: e.target.value };
                      setServices(copy);
                    }}
                    placeholder="Optional pricing note (leave blank if custom)"
                  />
                </div>
              ))}
            </div>

            <div>
              <Label htmlFor="ob-pricing">General Pricing Info (optional)</Label>
              <Textarea
                id="ob-pricing"
                value={pricingInfo}
                onChange={(e) => setPricingInfo(e.target.value)}
                placeholder="Leave blank if you only share pricing on discovery calls — AI will never invent prices."
              />
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-4">
            <div>
              <Label htmlFor="ob-ind">Target Industries (comma-separated)</Label>
              <Input
                id="ob-ind"
                value={industriesText}
                onChange={(e) => setIndustriesText(e.target.value)}
                placeholder={selectedPreset?.hintIndustries.join(', ') || 'SaaS, E-commerce, Fintech'}
              />
            </div>
            <div>
              <Label htmlFor="ob-target">Ideal Client Profile</Label>
              <Textarea
                id="ob-target"
                value={targetClientProfile}
                onChange={(e) => setTargetClientProfile(e.target.value)}
                placeholder={selectedPreset?.hintTargetClient || 'Who is your ideal buyer and company stage?'}
              />
            </div>
            <div>
              <Label htmlFor="ob-style">Communication Style</Label>
              <Textarea
                id="ob-style"
                value={communicationStyle}
                onChange={(e) => setCommunicationStyle(e.target.value)}
                placeholder={selectedPreset?.hintCommunicationStyle || 'Concise, direct, peer-to-peer, no hype.'}
              />
            </div>
          </div>
        )}

        <div className="flex items-center justify-between pt-3 border-t border-[var(--border)]">
          <Button type="button" variant="ghost" onClick={handleSkip}>
            Skip for now
          </Button>
          <div className="flex items-center gap-2">
            {step > 1 && (
              <Button type="button" variant="secondary" onClick={() => setStep(step - 1)}>
                <ArrowLeft className="h-4 w-4" /> Back
              </Button>
            )}
            {step < 3 ? (
              <Button type="button" onClick={() => setStep(step + 1)}>
                Next <ArrowRight className="h-4 w-4" />
              </Button>
            ) : (
              <Button type="button" onClick={handleFinish} loading={saving}>
                <Sparkles className="h-4 w-4" /> Save & Start
              </Button>
            )}
          </div>
        </div>
      </div>
    </Modal>
  );
}
