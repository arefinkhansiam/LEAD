import { useState } from 'react';
import { addDays } from 'date-fns';
import { CheckCircle2 } from 'lucide-react';
import { toast } from 'sonner';
import { CHANNELS, DEFAULT_FOLLOWUP_INTERVALS } from '@/lib/constants';
import { markOutreachAsSent } from '@/lib/leads';
import { useAuth } from '@/contexts/AuthContext';
import type { Company, OutreachChannel, OutreachMessage } from '@/types/database';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { Input, Label, Select } from '@/components/ui/Input';

export function MarkAsSentModal({
  open,
  onClose,
  company,
  message,
  onSuccess,
}: {
  open: boolean;
  onClose: () => void;
  company: Company;
  message: OutreachMessage | null;
  onSuccess: () => void;
}) {
  const { user, profile } = useAuth();
  const defaultInterval = profile?.default_followup_intervals?.[0] ?? DEFAULT_FOLLOWUP_INTERVALS[0];

  const [channel, setChannel] = useState<OutreachChannel>(message?.channel ?? 'email');
  const [sentAt, setSentAt] = useState(() => new Date().toISOString().slice(0, 16));
  const [scheduleFollowup, setScheduleFollowup] = useState(true);
  const [followupDate, setFollowupDate] = useState(() =>
    addDays(new Date(), defaultInterval).toISOString().slice(0, 10)
  );
  const [saving, setSaving] = useState(false);

  if (!message) return null;

  const handleConfirm = async () => {
    if (!user) return;
    setSaving(true);
    try {
      await markOutreachAsSent({
        userId: user.id,
        company,
        message,
        channel,
        sentAtIso: new Date(sentAt).toISOString(),
        nextFollowupIso: scheduleFollowup && followupDate ? new Date(`${followupDate}T09:00:00`).toISOString() : null,
      });
      toast.success('Marked as sent! Counters, timeline, and status updated.');
      onSuccess();
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to mark as sent');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Mark Message as Sent"
      description="Confirm when and where you sent this message. LeadFlow AI never sends messages automatically."
      maxWidth="max-w-md"
    >
      <div className="space-y-4">
        <div>
          <Label htmlFor="ms-chan">Channel Used</Label>
          <Select
            id="ms-chan"
            value={channel}
            onChange={(e) => setChannel(e.target.value as OutreachChannel)}
          >
            {CHANNELS.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </Select>
        </div>

        <div>
          <Label htmlFor="ms-date">Sent Date & Time</Label>
          <Input
            id="ms-date"
            type="datetime-local"
            value={sentAt}
            onChange={(e) => setSentAt(e.target.value)}
          />
        </div>

        <div className="rounded-[12px] border border-[var(--border)] bg-[var(--bg)] p-3 space-y-2.5">
          <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
            <input
              type="checkbox"
              checked={scheduleFollowup}
              onChange={(e) => setScheduleFollowup(e.target.checked)}
              className="accent-[var(--accent)]"
            />
            Schedule next follow-up automatically (+{defaultInterval} days)
          </label>
          {scheduleFollowup && (
            <Input
              type="date"
              value={followupDate}
              onChange={(e) => setFollowupDate(e.target.value)}
            />
          )}
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={handleConfirm} loading={saving}>
            <CheckCircle2 className="h-4 w-4" /> Confirm Sent
          </Button>
        </div>
      </div>
    </Modal>
  );
}
