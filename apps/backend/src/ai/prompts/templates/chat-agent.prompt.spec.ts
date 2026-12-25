import { describe, expect, it } from 'vitest';
import {
  CHAT_AGENT_PROMPT_VERSION,
  CHAT_AGENT_SYSTEM_PROMPT,
} from './chat-agent.prompt.js';

describe('CHAT_AGENT_SYSTEM_PROMPT (v4.3)', () => {
  it('bumps prompt version to v4.3, preserves near-miss guard, and documents inline images & on-demand vision', () => {
    expect(CHAT_AGENT_PROMPT_VERSION).toBe('v4.3');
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
    expect(CHAT_AGENT_SYSTEM_PROMPT).toContain('inspectDocumentImage');
  });
});
