import { describe, expect, it } from 'vitest';
import {
  QUERY_DECOMPOSE_SYSTEM_PROMPT,
  queryDecomposePrompt,
} from './query-decompose.prompt.js';

describe('QUERY_DECOMPOSE_SYSTEM_PROMPT', () => {
  it('guides decomposition for multi-constraint inference queries while preserving simple long queries', () => {
    expect(QUERY_DECOMPOSE_SYSTEM_PROMPT).toContain(
      'multi-constraint inference',
    );
    expect(QUERY_DECOMPOSE_SYSTEM_PROMPT).toContain('split by SUBJECT');
    expect(QUERY_DECOMPOSE_SYSTEM_PROMPT).toContain('<examples>');
    const userPrompt = queryDecomposePrompt.renderUser({
      semanticQuery: 'Thuật toán nào vừa A vừa B?',
      keywords: ['thuật toán', 'độ phức tạp'],
    });
    expect(userPrompt).toContain('<user_query>');
    expect(userPrompt).toContain('Thuật toán nào vừa A vừa B?');
  });
});
