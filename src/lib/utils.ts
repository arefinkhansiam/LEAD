import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import type { BusinessProfile } from '@/types/database';
import { SPAM_TRIGGER_PHRASES } from './constants';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function normalizeDomain(input: string | null | undefined): string | null {
  if (!input) return null;
  let cleaned = input.trim().toLowerCase();
  if (!cleaned) return null;
  cleaned = cleaned.replace(/^https?:\/\//, '').replace(/^www\./, '');
  cleaned = cleaned.split('/')[0].split('?')[0].split('#')[0];
  if (!cleaned || !cleaned.includes('.')) return null;
  return cleaned;
}

const LEGAL_SUFFIXES = new Set([
  'inc',
  'incorporated',
  'llc',
  'ltd',
  'limited',
  'corp',
  'corporation',
  'co',
  'company',
  'gmbh',
  'plc',
  'sa',
  'bv',
  'pty',
  'ag',
  'sarl',
  'lp',
  'llp',
]);

export function normalizeCompanyName(name: string | null | undefined): string {
  if (!name) return '';
  const cleaned = name
    .toLowerCase()
    .replace(/[^\w\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const parts = cleaned.split(' ').filter((part) => part && !LEGAL_SUFFIXES.has(part));
  return parts.join(' ');
}

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const dp: number[][] = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }
  return dp[m][n];
}

export function companyNameSimilarity(a: string, b: string): number {
  const na = normalizeCompanyName(a);
  const nb = normalizeCompanyName(b);
  if (!na || !nb) return 0;
  if (na === nb) return 1;
  const maxLen = Math.max(na.length, nb.length);
  if (maxLen === 0) return 1;
  const dist = levenshtein(na, nb);
  return 1 - dist / maxLen;
}

export function calculateBusinessProfileCompleteness(bp: Partial<BusinessProfile> | null | undefined): {
  percentage: number;
  missingFields: string[];
} {
  if (!bp) {
    return {
      percentage: 0,
      missingFields: [
        'Business name',
        'Description',
        'Services',
        'Industries',
        'Target client profile',
        'Communication style',
        'Sender name',
      ],
    };
  }

  const checks: Array<{ label: string; ok: boolean; weight: number }> = [
    { label: 'Business name', ok: Boolean(bp.business_name?.trim()), weight: 15 },
    { label: 'Description', ok: Boolean(bp.description?.trim()), weight: 15 },
    { label: 'Services', ok: Array.isArray(bp.services) && bp.services.length > 0, weight: 20 },
    { label: 'Industries', ok: Array.isArray(bp.industries) && bp.industries.length > 0, weight: 10 },
    { label: 'Target client profile', ok: Boolean(bp.target_client_profile?.trim()), weight: 15 },
    { label: 'Communication style', ok: Boolean(bp.communication_style?.trim()), weight: 10 },
    { label: 'Sender name', ok: Boolean(bp.sender_name?.trim()), weight: 10 },
    { label: 'Website or portfolio', ok: Boolean(bp.website?.trim() || (bp.portfolio_links && bp.portfolio_links.length > 0)), weight: 5 },
  ];

  const totalWeight = checks.reduce((acc, c) => acc + c.weight, 0);
  const earned = checks.reduce((acc, c) => acc + (c.ok ? c.weight : 0), 0);
  const missingFields = checks.filter((c) => !c.ok).map((c) => c.label);

  return {
    percentage: Math.round((earned / totalWeight) * 100),
    missingFields,
  };
}

export function wordCount(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

export function detectSpamPhrases(text: string): string[] {
  const lower = text.toLowerCase();
  return SPAM_TRIGGER_PHRASES.filter((phrase) => lower.includes(phrase));
}

export function formatDateTime(iso: string | null | undefined, timeZone?: string): string {
  if (!iso) return '—';
  try {
    const date = new Date(iso);
    return new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      timeZone: timeZone || undefined,
    }).format(date);
  } catch {
    return iso;
  }
}

export function formatDateOnly(iso: string | null | undefined, timeZone?: string): string {
  if (!iso) return '—';
  try {
    const date = new Date(iso);
    return new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      timeZone: timeZone || undefined,
    }).format(date);
  } catch {
    return iso;
  }
}

export function getScoreTier(score: number | null | undefined): {
  label: string;
  color: string;
  bgClass: string;
  textClass: string;
} {
  if (score === null || score === undefined) {
    return { label: 'Unscored', color: '#71717A', bgClass: 'bg-zinc-500/10', textClass: 'text-zinc-400' };
  }
  if (score >= 70) {
    return { label: 'High', color: '#C6F432', bgClass: 'bg-[#C6F432]/15', textClass: 'text-[#C6F432]' };
  }
  if (score >= 40) {
    return { label: 'Medium', color: '#F59E0B', bgClass: 'bg-amber-500/15', textClass: 'text-amber-400' };
  }
  return { label: 'Low', color: '#EF4444', bgClass: 'bg-red-500/15', textClass: 'text-red-400' };
}

export function isValidUrl(value: string): boolean {
  if (!value.trim()) return true;
  try {
    const url = new URL(value.startsWith('http') ? value : `https://${value}`);
    return Boolean(url.hostname && url.hostname.includes('.'));
  } catch {
    return false;
  }
}
