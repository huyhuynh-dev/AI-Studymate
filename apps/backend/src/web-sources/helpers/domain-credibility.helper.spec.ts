import { describe, expect, it } from 'vitest';
import {
  computeCompositeDiscoveryScore,
  computeFreshnessScore,
  evaluateDomainCredibility,
  isBlacklistedDomain,
} from './domain-credibility.helper.js';

describe('domain-credibility.helper', () => {
  it('nhận diện tên miền blacklist và phân loại Tier uy tín', () => {
    expect(isBlacklistedDomain('pinterest.com')).toBe(true);
    expect(isBlacklistedDomain('www.chegg.com')).toBe(true);
    expect(isBlacklistedDomain('arxiv.org')).toBe(false);

    expect(evaluateDomainCredibility('arxiv.org').tier).toBe(1);
    expect(evaluateDomainCredibility('hust.edu.vn').tier).toBe(1);
    expect(evaluateDomainCredibility('en.wikipedia.org').tier).toBe(2);
    expect(evaluateDomainCredibility('myrandomblog.dev').tier).toBe(3);
  });

  it('tính điểm freshness và composite score nằm trong [0, 1]', () => {
    const now = new Date('2026-12-03T00:00:00Z');
    expect(computeFreshnessScore('2026-06-01', false, now)).toBe(1);
    expect(computeFreshnessScore('2015', true, now)).toBe(0.65);

    const score = computeCompositeDiscoveryScore({
      relevanceScore: 0.9,
      credibilityScore: 0.95,
      freshnessScore: 1,
    });
    expect(score).toBeCloseTo(0.93, 4);
  });
});
