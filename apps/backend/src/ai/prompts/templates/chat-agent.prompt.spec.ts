import { describe, expect, it } from 'vitest';
import {
  CHAT_AGENT_PROMPT_VERSION,
  CHAT_AGENT_SYSTEM_PROMPT,
} from './chat-agent.prompt.js';

describe('CHAT_AGENT_SYSTEM_PROMPT (v4.2)', () => {
  it('bumps prompt version to v4.2 and distinguishes near-miss topical overlap from direct evidence', () => {
    expect(CHAT_AGENT_PROMPT_VERSION).toBe('v4.2');
    expect(CHAT_AGENT_SYSTEM_PROMPT).toContain(
      'Topical Relevance ≠ Direct Answer (Near-Miss Guard)',
    );
    expect(CHAT_AGENT_SYSTEM_PROMPT).toContain(
      'Valid Multi-Chunk Synthesis (Do NOT Over-Refuse)',
    );
    expect(CHAT_AGENT_SYSTEM_PROMPT).toContain(
      'attach strictly NO `[cX]` citations',
    );
  });
});
