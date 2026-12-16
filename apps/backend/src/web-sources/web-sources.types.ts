import type { CredibilityTier } from './helpers/domain-credibility.helper.js';

export const WEB_SOURCE_INGESTION_QUEUE = 'web-source-ingestion';

export type WebSearchScope = 'auto' | 'academic' | 'web';
export type WebSearchLanguagePreference = 'auto' | 'vi' | 'en';
export type WebSourceProvider =
  | 'tavily'
  | 'arxiv'
  | 'semantic_scholar'
  | 'openalex'
  | 'direct';
export type WebContentFormat = 'markdown' | 'pdf' | 'docx';

export interface WebDiscoveryCandidate {
  id: string;
  url: string;
  canonicalUrl: string;
  urlHash: string;
  domain: string;
  title: string;
  previewSnippet: string;
  favicon?: string;
  publishedDate?: string;
  sourceProvider: WebSourceProvider;
  contentFormat: 'web' | 'pdf' | 'docx';
  credibilityTier: CredibilityTier;
  credibilityLabel: string;
  credibilityScore: number;
  relevanceScore: number;
  freshnessScore: number;
  compositeScore: number;
  citationCount?: number;
  authors?: string[];
  arxivId?: string;
  doi?: string;
  alreadyInConversation: boolean;
}

export type WebDiscoverySseEvent =
  | {
      type: 'stage';
      stage: 'planning' | 'searching' | 'ranking';
      message: string;
    }
  | {
      type: 'plan';
      useAcademicApis: boolean;
      webQueries: string[];
      academicQuery?: string;
      reasoningSummary: string;
    }
  | {
      type: 'source_warning';
      provider: 'tavily' | 'arxiv' | 'semantic_scholar' | 'openalex' | 'reranker';
      message: string;
    }
  | {
      type: 'result';
      candidates: WebDiscoveryCandidate[];
      totalFound: number;
    }
  | {
      type: 'error';
      message: string;
    }
  | {
      type: 'done';
    };

export type WebIngestItemStatus =
  | 'queued'
  | 'fetching'
  | 'extracting'
  | 'embedding'
  | 'ready'
  | 'duplicate'
  | 'failed';

export interface WebIngestBatchItem {
  itemId: string;
  sourceUrl: string;
  canonicalUrl: string;
  urlHash: string;
  domain: string;
  title: string;
  status: WebIngestItemStatus;
  documentId?: string;
  fileName?: string;
  mimeType?: string;
  cachedFromGlobal?: boolean;
  extractorUsed?: string;
  backgroundIndexing?: boolean;
  errorCode?: string;
  errorMessage?: string;
  updatedAt: string;
}

export interface WebIngestBatchSnapshot {
  batchId: string;
  conversationId: string;
  userId: string;
  createdAt: string;
  updatedAt: string;
  completedAt?: string;
  items: WebIngestBatchItem[];
}

export type WebIngestSseEvent =
  | {
      type: 'snapshot';
      batch: WebIngestBatchSnapshot;
    }
  | {
      type: 'item_updated';
      batchId: string;
      item: WebIngestBatchItem;
    }
  | {
      type: 'batch_completed';
      batch: WebIngestBatchSnapshot;
    };

export interface WebIngestJobPayload {
  batchId: string;
  itemId: string;
  conversationId: string;
  userId: string;
  sourceUrl: string;
  canonicalUrl: string;
  urlHash: string;
  domain: string;
  suggestedTitle?: string;
  favicon?: string;
  publishedDate?: string;
  credibilityTier?: CredibilityTier;
  credibilityScore?: number;
  sourceProvider?: WebSourceProvider;
  arxivId?: string;
  doi?: string;
}
