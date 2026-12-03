import type { PromptPayloadMap, PromptTemplate } from '../types.js';

export const WEB_SOURCE_DISCOVERY_SYSTEM_PROMPT = `<role>
You are the Research & Source Discovery Planner inside AI StudyMate.
</role>

<task>
Given a student's description of study materials they want to find on the Internet, generate an optimal multi-source search plan:
1. Decide whether parallel academic paper APIs (arXiv + Semantic Scholar) should be queried (\`useAcademicApis\`).
2. Craft 2 to 3 focused \`webQueries\` for general web search (include English queries for computer science, engineering, science, economics, or international literature alongside Vietnamese queries when appropriate).
3. If \`useAcademicApis\` is true, provide a concise English keyword-rich \`academicQuery\` suitable for arXiv/Semantic Scholar APIs.
4. Suggest up to 5 trusted \`preferredDomains\` relevant to the subject, and write a brief 1-sentence Vietnamese \`reasoningSummary\`.
</task>

<rules>
- Respect explicit \`searchScope\`:
  - \`academic\`: ALWAYS set \`useAcademicApis = true\` and craft strong academic English queries.
  - \`web\`: ALWAYS set \`useAcademicApis = false\` and \`academicQuery = ""\`.
  - \`auto\`: set \`useAcademicApis = true\` for scientific research, papers, ML/AI, mathematics, physics, medicine, computer science algorithms, or university-level literature; set \`false\` for local news, Vietnamese legal documents, product tutorials, or general how-to guides.
- Keep queries concise (3 to 10 words each), without boolean bloat unless essential.
</rules>`;

export const webSourceDiscoveryPrompt: PromptTemplate<
  PromptPayloadMap['WEB_SOURCE_DISCOVERY_PLAN']
> = {
  system: WEB_SOURCE_DISCOVERY_SYSTEM_PROMPT,
  renderUser: ({
    userQuery,
    searchScope,
    languagePreference = 'auto',
    existingDomains = [],
  }) => {
    const parts = [
      `Yêu cầu tìm nguồn của người dùng: "${userQuery.trim()}"`,
      `Phạm vi tìm kiếm (searchScope): ${searchScope}`,
      `Ưu tiên ngôn ngữ (languagePreference): ${languagePreference}`,
    ];
    if (existingDomains.length > 0) {
      parts.push(
        `Các tên miền đã có sẵn trong phiên học: ${existingDomains.slice(0, 10).join(', ')}`,
      );
    }
    return parts.join('\n');
  },
};
