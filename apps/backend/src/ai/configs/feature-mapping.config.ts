import type { ModelProfile } from '../ai-model.factory.js';
import type { FeatureKey } from '../prompts/types.js';

export type AiFeatureKey =
  | FeatureKey
  | 'DOCUMENT_RERANK'
  | 'VOICE_TRANSCRIPTION'
  | 'IMAGE_GENERATION';

export interface FeatureRuntimeConfig {
  profile: ModelProfile;
  temperature?: number;
  maxRetries?: number;
  maxOutputTokens?: number;
  providerOptions?: Record<string, Record<string, unknown>>;
}

export const FEATURE_MAP: Record<AiFeatureKey, FeatureRuntimeConfig> = {
  SUMMARIZE_GENERATE: {
    profile: 'REASONING',
    temperature: 0.2,
    providerOptions: {
      google: { responseMimeType: 'application/json' },
    },
  },
  SUMMARIZE_REFINE: {
    profile: 'STANDARD',
    temperature: 0.2,
  },
  QUIZ_GENERATE: {
    profile: 'REASONING',
    temperature: 0.4,
    maxRetries: 2,
  },
  ESSAY_GRADE: {
    profile: 'REASONING',
    temperature: 0.2,
  },
  FLASHCARD_GENERATE: {
    profile: 'REASONING',
    maxRetries: 2,
  },
  BLOCKNOTE_EDIT: {
    profile: 'STANDARD',
  },
  CHAT_AGENT: {
    profile: 'REASONING',
    temperature: 0.5,
  },
  AUTO_HEADER: {
    profile: 'FAST',
    temperature: 0.1,
    providerOptions: {
      ollama: { think: false },
    },
  },
  FOLLOW_UP_SUGGESTIONS: {
    profile: 'FAST',
  },
  VISION_OCR: {
    profile: 'VISION',
    temperature: 0.1,
    maxRetries: 2,
  },
  VISION_INSPECT: {
    profile: 'VISION',
    temperature: 0.1,
    maxRetries: 1,
    maxOutputTokens: 1024,
  },
  QUERY_DECOMPOSE: {
    profile: 'FAST',
    temperature: 0.1,
    maxRetries: 1,
    maxOutputTokens: 1024,
  },
  CHAT_COMPACTION: {
    profile: 'FAST',
    temperature: 0.1,
    maxRetries: 1,
    providerOptions: {
      ollama: { think: false },
    },
  },
  WEB_SOURCE_DISCOVERY_PLAN: {
    profile: 'FAST',
    temperature: 0.1,
    maxRetries: 1,
    maxOutputTokens: 500,
    providerOptions: {
      ollama: { think: false },
    },
  },
  DOCUMENT_RERANK: {
    profile: 'RERANK',
    maxRetries: 1,
  },
  VOICE_TRANSCRIPTION: {
    profile: 'TRANSCRIPTION',
    maxRetries: 1,
    providerOptions: {
      openai: {
        temperature: 0,
        responseFormat: 'verbose_json',
      },
    },
  },
  IMAGE_GENERATION: {
    profile: 'IMAGE_GENERATION',
    maxRetries: 1,
  },
};
