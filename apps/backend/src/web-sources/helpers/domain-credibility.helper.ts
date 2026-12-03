export type CredibilityTier = 1 | 2 | 3;

export interface DomainCredibilityResult {
  tier: CredibilityTier;
  score: number;
  label: string;
}

const BLACKLISTED_DOMAINS = new Set([
  'pinterest.com',
  'pinterest.co.uk',
  'quora.com',
  'coursehero.com',
  'chegg.com',
  'studocu.com',
  '123docz.net',
  'luanvan.net.vn',
  'tailieu.vn',
  'scribd.com',
  'slideshare.net',
  'brainly.com',
  'w3schools.blog',
  'findanyanswer.com',
]);

const TIER_1_EXACT_DOMAINS = new Set([
  'arxiv.org',
  'export.arxiv.org',
  'semanticscholar.org',
  'scholar.google.com',
  'ieee.org',
  'ieeexplore.ieee.org',
  'acm.org',
  'dl.acm.org',
  'springer.com',
  'link.springer.com',
  'nature.com',
  'science.org',
  'sciencedirect.com',
  'pubmed.ncbi.nlm.nih.gov',
  'ncbi.nlm.nih.gov',
  'openreview.net',
  'aclanthology.org',
  'proceedings.neurips.cc',
  'proceedings.mlr.press',
  'developer.mozilla.org',
  'react.dev',
  'nextjs.org',
  'typescriptlang.org',
  'docs.python.org',
  'nodejs.org',
  'nestjs.com',
  'postgresql.org',
  'prisma.io',
  'pytorch.org',
  'tensorflow.org',
  'huggingface.co',
  'kubernetes.io',
  'docs.docker.com',
  'vercel.com',
  'stanford.edu',
  'mit.edu',
  'harvard.edu',
  'berkeley.edu',
  'ox.ac.uk',
  'cam.ac.uk',
  'unesco.org',
  'who.int',
]);

const TIER_1_SUFFIXES = [
  '.edu',
  '.edu.vn',
  '.gov',
  '.gov.vn',
  '.ac.uk',
  '.ac.jp',
  '.edu.au',
  '.edu.sg',
];

const TIER_2_DOMAINS = new Set([
  'wikipedia.org',
  'en.wikipedia.org',
  'vi.wikipedia.org',
  'britannica.com',
  'github.com',
  'stackoverflow.com',
  'stackexchange.com',
  'coursera.org',
  'edx.org',
  'khanacademy.org',
  'geeksforgeeks.org',
  'baeldung.com',
  'realpython.com',
  'viblo.asia',
  'towardsdatascience.com',
  'distill.pub',
  'researchgate.net',
  'kaggle.com',
  'martinfolwer.com',
  'martinfowler.com',
  'web.dev',
  'cloudflare.com',
  'learn.microsoft.com',
  'aws.amazon.com',
]);

function matchesDomainOrSubdomain(domain: string, candidate: string): boolean {
  return domain === candidate || domain.endsWith(`.${candidate}`);
}

export function isBlacklistedDomain(domain: string): boolean {
  const normalized = domain.trim().toLowerCase().replace(/^www\./, '');
  if (!normalized) return true;
  for (const blocked of BLACKLISTED_DOMAINS) {
    if (matchesDomainOrSubdomain(normalized, blocked)) {
      return true;
    }
  }
  return false;
}

export function evaluateDomainCredibility(
  domain: string,
  options?: { isAcademicApi?: boolean; citationCount?: number },
): DomainCredibilityResult {
  const normalized = domain.trim().toLowerCase().replace(/^www\./, '');

  const isTier1Exact = Array.from(TIER_1_EXACT_DOMAINS).some((d) =>
    matchesDomainOrSubdomain(normalized, d),
  );
  const isTier1Suffix = TIER_1_SUFFIXES.some((suffix) =>
    normalized.endsWith(suffix),
  );

  if (options?.isAcademicApi || isTier1Exact || isTier1Suffix) {
    const citationBoost =
      typeof options?.citationCount === 'number' && options.citationCount >= 50
        ? 0.03
        : 0;
    return {
      tier: 1,
      score: Math.min(1, 0.95 + citationBoost),
      label: 'Học thuật / Chính thống',
    };
  }

  const isTier2 = Array.from(TIER_2_DOMAINS).some((d) =>
    matchesDomainOrSubdomain(normalized, d),
  );
  if (isTier2) {
    return {
      tier: 2,
      score: 0.8,
      label: 'Tham khảo tin cậy',
    };
  }

  return {
    tier: 3,
    score: 0.55,
    label: 'Nguồn Web',
  };
}

export function computeFreshnessScore(
  publishedDate?: string | number | null,
  isAcademic = false,
  now = new Date(),
): number {
  if (!publishedDate) {
    return isAcademic ? 0.65 : 0.6;
  }

  let year: number | null = null;
  if (typeof publishedDate === 'number' && Number.isFinite(publishedDate)) {
    year = publishedDate;
  } else if (typeof publishedDate === 'string') {
    const trimmed = publishedDate.trim();
    if (/^\d{4}$/.test(trimmed)) {
      year = Number.parseInt(trimmed, 10);
    } else {
      const parsedMs = Date.parse(trimmed);
      if (Number.isFinite(parsedMs)) {
        year = new Date(parsedMs).getUTCFullYear();
      }
    }
  }

  if (year === null || year < 1900 || year > now.getUTCFullYear() + 1) {
    return isAcademic ? 0.65 : 0.6;
  }

  const ageYears = Math.max(0, now.getUTCFullYear() - year);
  if (ageYears <= 1) return 1.0;
  if (ageYears <= 2) return 0.9;
  if (ageYears <= 4) return 0.8;
  if (ageYears <= 7) return 0.7;
  return isAcademic ? 0.65 : 0.5;
}

export function computeCompositeDiscoveryScore(params: {
  relevanceScore: number;
  credibilityScore: number;
  freshnessScore: number;
}): number {
  const clamp01 = (v: number) => Math.max(0, Math.min(1, Number.isFinite(v) ? v : 0));
  const relevance = clamp01(params.relevanceScore);
  const credibility = clamp01(params.credibilityScore);
  const freshness = clamp01(params.freshnessScore);

  const total = 0.55 * relevance + 0.3 * credibility + 0.15 * freshness;
  return Number(clamp01(total).toFixed(4));
}
