import { describe, expect, it } from 'vitest';
import {
  CHAT_AGENT_PROMPT_VERSION,
  CHAT_AGENT_SYSTEM_PROMPT,
} from './chat-agent.prompt.js';

describe('CHAT_AGENT_SYSTEM_PROMPT (v4.4)', () => {
  it('bumps prompt version to v4.4, preserves near-miss guard, and documents multimodal visual routing', () => {
    expect(CHAT_AGENT_PROMPT_VERSION).toBe('v4.4');
    expect(CHAT_AGENT_SYSTEM_PROMPT).toContain(
      'Topical Relevance ≠ Direct Answer (Near-Miss Guard)',
    );
    expect(CHAT_AGENT_SYSTEM_PROMPT).toContain(
      'Valid Multi-Chunk Synthesis (Do NOT Over-Refuse)',
    );
    expect(CHAT_AGENT_SYSTEM_PROMPT).toContain(
      'attach strictly NO `[cX]` citations',
    );
    expect(CHAT_AGENT_SYSTEM_PROMPT).toContain('studymate-asset:img1');
    expect(CHAT_AGENT_SYSTEM_PROMPT).toContain('studymate-asset:webimg1');
    expect(CHAT_AGENT_SYSTEM_PROMPT).toContain('studymate-asset:gen1');
    expect(CHAT_AGENT_SYSTEM_PROMPT).toContain('inspectDocumentImage');
    expect(CHAT_AGENT_SYSTEM_PROMPT).toContain('generateIllustrationImage');
    expect(CHAT_AGENT_SYSTEM_PROMPT).toContain('html-preview');
  });
});
