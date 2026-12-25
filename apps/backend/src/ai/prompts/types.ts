import type { AvailableDocumentItem } from '../../documents/services/retrieval.service.js';
import type { BloomDistribution } from '../../common/types/bloom.types.js';
import type { ActiveWordDocumentPromptContext } from './templates/superdoc-agent.prompt.js';
import type { ResolvedWorkspaceContext } from './workspace-context.types.js';
import type {
  BudgetDoc,
  GenerateFlashcardsRequest,
} from '../schemas/flashcard-ai.schema.js';
import type { AIQuestionType } from '../schemas/quiz-ai.schema.js';

export type QuizDifficulty = 'basic' | 'applied' | 'advanced';

export interface QuizRemediationFocus {
  weakTopics: string[];
  missingPoints: string[];
  priorFailedQuestions: string[];
}

export interface PromptPayloadMap {
  SUMMARIZE_GENERATE: {
    contextText: string;
    mode: 'key_takeaways' | 'study_guide' | 'qa_style';
    length: 'short' | 'standard' | 'detailed';
    scope: 'conversation' | 'document' | 'section';
    sectionInfo?: string;
    customInstruction?: string;
  };
  SUMMARIZE_REFINE: {
    currentBlocksJson: string;
    instruction: string;
  };
  QUIZ_GENERATE: {
    context: string;
    types: AIQuestionType[];
    count: number;
    difficulty: QuizDifficulty;
    bloomQuota?: BloomDistribution;
    remediationFocus?: QuizRemediationFocus;
  };
  ESSAY_GRADE: {
    questionPlain: string;
    points: number;
    samplePlain?: string | null;
    criteria: string[];
    plainAnswer: string;
  };
  FLASHCARD_GENERATE: {
    req: GenerateFlashcardsRequest;
    docs: Array<BudgetDoc & { truncated: boolean }>;
    existingFronts: string[];
    deckName?: string;
  };
  CHAT_AGENT: {
    baseSystemPrompt?: string;
    availableDocuments?: AvailableDocumentItem[];
    attachedDocumentIds?: string[];
    activeWordDocument?: ActiveWordDocumentPromptContext;
    workspaceContext?: ResolvedWorkspaceContext;
  };
  AUTO_HEADER: {
    firstMessageSnippet: string;
  };
  FOLLOW_UP_SUGGESTIONS: {
    lastAssistantResponse: string;
    lastUserQuestion?: string;
  };
  BLOCKNOTE_EDIT: {
    baseHtmlSystemPrompt: string;
  };
  VISION_OCR: {
    fileName?: string;
  };
  VISION_INSPECT: {
    question: string;
    caption?: string | null;
    existingDescription?: string | null;
    fileName?: string;
    pageNo?: number | null;
    assetType?: string;
  };
  QUERY_DECOMPOSE: {
    semanticQuery: string;
    keywords: string[];
  };
  CHAT_COMPACTION: {
    transcriptToCompact: string;
    previousSummary?: string;
    maxSummaryChars?: number;
  };
  WEB_SOURCE_DISCOVERY_PLAN: {
    userQuery: string;
    searchScope: 'auto' | 'academic' | 'web';
    languagePreference?: 'auto' | 'vi' | 'en';
    existingDomains?: string[];
  };
}

export type FeatureKey = keyof PromptPayloadMap;

export interface RenderedPrompt {
  system: string;
  prompt: string;
}

export interface PromptTemplate<TVariables> {
  system?: string | ((vars: TVariables) => string);
  renderUser?: (vars: TVariables) => string;
}
