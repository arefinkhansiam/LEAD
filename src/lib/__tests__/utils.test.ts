import { describe, expect, it } from 'vitest';
import {
  calculateBusinessProfileCompleteness,
  companyNameSimilarity,
  detectSpamPhrases,
  getScoreTier,
  normalizeCompanyName,
  normalizeDomain,
  wordCount,
} from '../utils';

describe('LeadFlow AI utilities', () => {
  it('normalizes domains cleanly', () => {
    expect(normalizeDomain('https://www.AcmeStudio.io/about?ref=1')).toBe('acmestudio.io');
    expect(normalizeDomain('http://sub.domain.com/')).toBe('sub.domain.com');
    expect(normalizeDomain('not-a-domain')).toBeNull();
  });

  it('normalizes company names and detects fuzzy duplicates >= 0.85', () => {
    expect(normalizeCompanyName('Acme Growth, Inc.')).toBe('acme growth');
    expect(normalizeCompanyName('Acme Growth LLC')).toBe('acme growth');
    expect(companyNameSimilarity('Acme Growth Inc.', 'Acme Growth LLC')).toBe(1);
    expect(companyNameSimilarity('Acme Growth Studio', 'Acme Growth Studios')).toBeGreaterThanOrEqual(
      0.85
    );
    expect(companyNameSimilarity('Acme Growth', 'Totally Different Corp')).toBeLessThan(0.5);
  });

  it('calculates business profile completeness accurately', () => {
    const empty = calculateBusinessProfileCompleteness(null);
    expect(empty.percentage).toBe(0);

    const partial = calculateBusinessProfileCompleteness({
      business_name: 'Apex Agency',
      description: 'We help SaaS brands.',
      services: [{ name: 'Clipping', description: 'Short form' }],
      industries: ['SaaS'],
      target_client_profile: 'B2B SaaS',
      communication_style: 'Direct',
      sender_name: 'Alex',
      website: 'https://apex.io',
    });
    expect(partial.percentage).toBe(100);
    expect(partial.missingFields).toEqual([]);
  });

  it('detects spam/filler phrases and counts words', () => {
    expect(wordCount('Hello world  from   LeadFlow')).toBe(4);
    expect(detectSpamPhrases('I hope this email finds you well, act now!')).toEqual([
      'act now',
      'i hope this email finds you well',
    ]);
  });

  it('maps score tiers correctly', () => {
    expect(getScoreTier(85).label).toBe('High');
    expect(getScoreTier(55).label).toBe('Medium');
    expect(getScoreTier(20).label).toBe('Low');
    expect(getScoreTier(null).label).toBe('Unscored');
  });
});
