import { useState } from 'react';
import Papa from 'papaparse';
import { Upload, Download, CheckCircle2, AlertTriangle } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabase';
import { createLeadWithRelations, findDuplicateCompanies } from '@/lib/leads';
import { Button } from '@/components/ui/Button';
import { Select } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';

const TARGET_FIELDS = [
  { key: 'skip', label: '— Skip column —' },
  { key: 'name', label: 'Company Name *' },
  { key: 'website', label: 'Website' },
  { key: 'industry', label: 'Industry' },
  { key: 'country', label: 'Country' },
  { key: 'company_size', label: 'Company Size' },
  { key: 'description', label: 'Description' },
  { key: 'contact_name', label: 'Contact Name' },
  { key: 'contact_title', label: 'Contact Title' },
  { key: 'contact_email', label: 'Contact Email' },
  { key: 'contact_phone', label: 'Contact Phone' },
  { key: 'linkedin_url', label: 'LinkedIn URL' },
  { key: 'notes', label: 'Notes' },
] as const;

type TargetFieldKey = (typeof TARGET_FIELDS)[number]['key'];

function autoMapHeader(header: string): TargetFieldKey {
  const h = header.toLowerCase().trim();
  if (h.includes('company') || h === 'name' || h === 'organization') return 'name';
  if (h.includes('web') || h.includes('url') || h === 'domain') return 'website';
  if (h.includes('industry')) return 'industry';
  if (h.includes('country') || h.includes('location')) return 'country';
  if (h.includes('size') || h.includes('employees')) return 'company_size';
  if (h.includes('desc')) return 'description';
  if (h.includes('contact') && h.includes('name')) return 'contact_name';
  if (h.includes('title') || h.includes('role')) return 'contact_title';
  if (h.includes('email')) return 'contact_email';
  if (h.includes('phone')) return 'contact_phone';
  if (h.includes('linkedin')) return 'linkedin_url';
  if (h.includes('note')) return 'notes';
  return 'skip';
}

export function CsvImportModal({
  open,
  onClose,
  onComplete,
}: {
  open: boolean;
  onClose: () => void;
  onComplete: () => void;
}) {
  const { user } = useAuth();
  const [filename, setFilename] = useState('');
  const [headers, setHeaders] = useState<string[]>([]);
  const [rows, setRows] = useState<Record<string, string>[]>([]);
  const [mapping, setMapping] = useState<Record<string, TargetFieldKey>>({});
  const [importing, setImporting] = useState(false);
  const [progress, setProgress] = useState(0);
  const [summary, setSummary] = useState<{
    created: number;
    skipped: number;
    failed: number;
    errors: Array<{ row: number; reason: string }>;
  } | null>(null);

  const downloadTemplate = () => {
    const csv = Papa.unparse([
      {
        company_name: 'Acme Studio',
        website: 'https://acmestudio.io',
        industry: 'Media',
        country: 'United States',
        contact_name: 'Jane Doe',
        contact_title: 'Head of Growth',
        contact_email: 'jane@acmestudio.io',
        notes: 'Podcast network',
      },
    ]);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'leadflow-import-template.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleFile = (file: File) => {
    setFilename(file.name);
    setSummary(null);
    Papa.parse<Record<string, string>>(file, {
      header: true,
      skipEmptyLines: true,
      complete: (res) => {
        const cols = res.meta.fields ?? [];
        setHeaders(cols);
        setRows(res.data ?? []);
        const auto: Record<string, TargetFieldKey> = {};
        cols.forEach((c) => {
          auto[c] = autoMapHeader(c);
        });
        setMapping(auto);
      },
      error: (err) => toast.error(err.message),
    });
  };

  const handleImport = async () => {
    if (!user || rows.length === 0) return;
    const hasNameMapped = Object.values(mapping).includes('name');
    if (!hasNameMapped) {
      toast.error('Map at least one column to Company Name.');
      return;
    }

    setImporting(true);
    setProgress(0);
    let created = 0;
    let skipped = 0;
    let failed = 0;
    const errors: Array<{ row: number; reason: string }> = [];

    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const mapped: Record<string, string> = {};
      for (const [col, target] of Object.entries(mapping)) {
        if (target !== 'skip' && row[col]) {
          mapped[target] = row[col].trim();
        }
      }

      if (!mapped.name) {
        failed++;
        errors.push({ row: i + 2, reason: 'Missing company name' });
      } else {
        try {
          const dups = await findDuplicateCompanies(user.id, {
            name: mapped.name,
            website: mapped.website,
            emails: mapped.contact_email ? [mapped.contact_email] : [],
          });
          if (dups.length > 0) {
            skipped++;
            errors.push({ row: i + 2, reason: `Duplicate: ${dups[0].reason}` });
          } else {
            await createLeadWithRelations(user.id, {
              name: mapped.name,
              website: mapped.website,
              industry: mapped.industry,
              country: mapped.country,
              company_size: mapped.company_size,
              description: mapped.description,
              linkedin_url: mapped.linkedin_url,
              notes: mapped.notes,
              lead_source: 'CSV Import',
              contacts: mapped.contact_name
                ? [
                    {
                      full_name: mapped.contact_name,
                      job_title: mapped.contact_title,
                      email: mapped.contact_email,
                      phone: mapped.contact_phone,
                      is_primary: true,
                    },
                  ]
                : [],
            });
            created++;
          }
        } catch (err) {
          failed++;
          errors.push({
            row: i + 2,
            reason: err instanceof Error ? err.message : 'Insert error',
          });
        }
      }

      setProgress(Math.round(((i + 1) / rows.length) * 100));
    }

    await supabase.from('import_history').insert({
      user_id: user.id,
      filename,
      total_rows: rows.length,
      created_count: created,
      skipped_count: skipped,
      failed_count: failed,
      errors,
    });

    setSummary({ created, skipped, failed, errors });
    setImporting(false);
    toast.success(`Import finished: ${created} created, ${skipped} duplicates skipped`);
  };

  const downloadErrors = () => {
    if (!summary?.errors.length) return;
    const csv = Papa.unparse(summary.errors);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'leadflow-import-errors.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Import Leads from CSV"
      description="Auto-maps columns, previews rows, and detects duplicates before importing."
      maxWidth="max-w-3xl"
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="inline-flex items-center gap-2 rounded-[10px] border border-[var(--border)] bg-[var(--bg)] px-4 py-2 text-xs font-medium cursor-pointer hover:border-[var(--accent)]">
            <Upload className="h-4 w-4 text-[var(--accent)]" />
            <span>{filename || 'Choose CSV file'}</span>
            <input
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handleFile(file);
              }}
            />
          </label>
          <Button variant="ghost" size="sm" onClick={downloadTemplate}>
            <Download className="h-4 w-4" /> Download Template
          </Button>
        </div>

        {headers.length > 0 && !summary && (
          <>
            <div className="rounded-[12px] border border-[var(--border)] bg-[var(--bg)] p-3 space-y-2 max-h-56 overflow-y-auto">
              <p className="text-xs font-medium text-[var(--muted)]">
                Column Mapping ({rows.length} rows detected)
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {headers.map((h) => (
                  <div key={h} className="flex items-center gap-2">
                    <span className="text-xs font-mono truncate w-32">{h}</span>
                    <Select
                      value={mapping[h] ?? 'skip'}
                      onChange={(e) =>
                        setMapping({ ...mapping, [h]: e.target.value as TargetFieldKey })
                      }
                      className="h-8 text-xs flex-1"
                    >
                      {TARGET_FIELDS.map((tf) => (
                        <option key={tf.key} value={tf.key}>
                          {tf.label}
                        </option>
                      ))}
                    </Select>
                  </div>
                ))}
              </div>
            </div>

            <div className="overflow-x-auto rounded-[12px] border border-[var(--border)] max-h-48">
              <table className="w-full text-xs text-left">
                <thead className="bg-[var(--bg)] border-b border-[var(--border)] text-[var(--muted)]">
                  <tr>
                    <th className="p-2">#</th>
                    {headers.slice(0, 5).map((h) => (
                      <th key={h} className="p-2">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {rows.slice(0, 20).map((r, idx) => (
                    <tr key={idx}>
                      <td className="p-2 font-mono text-[var(--muted)]">{idx + 1}</td>
                      {headers.slice(0, 5).map((h) => (
                        <td key={h} className="p-2 truncate max-w-[140px]">
                          {r[h] || '—'}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {importing && (
              <div className="space-y-1">
                <div className="h-2 rounded-full bg-[var(--elevated)] overflow-hidden">
                  <div
                    className="h-full bg-[var(--accent)] transition-all"
                    style={{ width: `${progress}%` }}
                  />
                </div>
                <p className="text-xs font-mono text-[var(--muted)] text-right">{progress}%</p>
              </div>
            )}

            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={onClose} disabled={importing}>
                Cancel
              </Button>
              <Button onClick={handleImport} loading={importing}>
                Confirm & Import {rows.length} Rows
              </Button>
            </div>
          </>
        )}

        {summary && (
          <div className="rounded-[12px] border border-[var(--border)] bg-[var(--bg)] p-4 space-y-3">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <CheckCircle2 className="h-5 w-5 text-[var(--success)]" />
              Import Summary
            </div>
            <div className="grid grid-cols-3 gap-3 text-center">
              <div className="rounded-lg bg-[var(--surface)] p-2.5 border border-[var(--border)]">
                <p className="text-lg font-mono font-bold text-[var(--accent)]">{summary.created}</p>
                <p className="text-xs text-[var(--muted)]">Created</p>
              </div>
              <div className="rounded-lg bg-[var(--surface)] p-2.5 border border-[var(--border)]">
                <p className="text-lg font-mono font-bold text-amber-400">{summary.skipped}</p>
                <p className="text-xs text-[var(--muted)]">Duplicates Skipped</p>
              </div>
              <div className="rounded-lg bg-[var(--surface)] p-2.5 border border-[var(--border)]">
                <p className="text-lg font-mono font-bold text-red-400">{summary.failed}</p>
                <p className="text-xs text-[var(--muted)]">Failed</p>
              </div>
            </div>
            {summary.errors.length > 0 && (
              <div className="flex items-center justify-between text-xs text-amber-300">
                <span className="flex items-center gap-1.5">
                  <AlertTriangle className="h-4 w-4" /> {summary.errors.length} row notes/errors
                </span>
                <Button size="sm" variant="secondary" onClick={downloadErrors}>
                  <Download className="h-3.5 w-3.5" /> Download Error CSV
                </Button>
              </div>
            )}
            <div className="flex justify-end">
              <Button onClick={onComplete}>Done</Button>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
