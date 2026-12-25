import { tool } from 'ai';
import { z } from 'zod';
import type {
  SearchInternetCallback,
  SearchInternetImageItem,
  SearchInternetResultItem,
  SearchInternetToolOutput,
  ToolCallTracker,
} from '../../types.js';

export const searchInternetInputSchema = z.object({
  query: z
    .string()
    .min(1)
    .describe(
      'Concise keyword-optimized search query in the appropriate language (English for international papers/tech, Vietnamese for local news/regulations).',
    ),
  searchDepth: z
    .enum(['basic', 'advanced'])
    .default('basic')
    .describe(
      'Search depth: "basic" for quick lookups or general concepts (1 credit); "advanced" for in-depth academic research (2 credits).',
    ),
  language: z
    .string()
    .optional()
    .describe(
      'ISO 639-1 language code (e.g., "vi", "en") matching the query to prioritize results in that language.',
    ),
  timeRange: z
    .enum(['day', 'week', 'month', 'year'])
    .optional()
    .describe(
      'Time filter when the user asks for recent or up-to-date information.',
    ),
  includeDomains: z
    .array(z.string())
    .max(10)
    .optional()
    .describe(
      'Trusted domains to prioritize (e.g., ["arxiv.org", "wikipedia.org", "moet.gov.vn"]).',
    ),
  excludeDomains: z
    .array(z.string())
    .max(10)
    .optional()
    .describe('Domains to exclude from search results.'),
  exactMatch: z
    .boolean()
    .default(false)
    .describe(
      'Set to true ONLY when the query contains an explicit double-quoted phrase (e.g., \'"Node.js" Event Loop\'). Keep false for standard keyword queries.',
    ),
  includeImages: z
    .boolean()
    .default(false)
    .describe(
      'Set to true when public web images/diagrams/photos would genuinely clarify the explanation or when the student explicitly asks for images from the Internet. Returns embeddable [webimgX] references.',
    ),
});

export function toSearchInternetLightweightOutput(
  output?: SearchInternetToolOutput,
): Record<string, unknown> | undefined {
  if (!output) return undefined;
  const domains = [
    ...new Set(
      (output.results || [])
        .map((r) => r.domain)
        .filter((d): d is string => Boolean(d)),
    ),
  ].slice(0, 8);
  return {
    query: output.query,
    totalResults: output.totalResults,
    domains,
    citationIds: (output.results || []).map((r) => r.citationId),
    ...(output.images && output.images.length > 0
      ? { imageRefs: output.images.map((img) => img.imageRef) }
      : {}),
    message: output.message,
    ...(output.error ? { error: true } : {}),
  };
}

export function createSearchInternetTool(
  callback: SearchInternetCallback,
  tracker?: ToolCallTracker,
) {
  return tool({
    description:
      'Search the public Internet via Tavily Search API for factual information, academic papers, technical docs, or recent developments not covered in the user’s workspace documents. Also searches for embeddable public web images, diagrams, flowcharts, and illustrations ([webimgX]) when includeImages is set to true. NEVER use this for private user data, grades, unpublished internal coursework, or searching the student\'s own StudyMate notes/decks/quizzes/past conversations (use searchWorkspaceResources instead). Returns snippets with web citation IDs [wX] and optional [webimgX] image references.',
    inputSchema: searchInternetInputSchema,
    execute: async (input, { toolCallId }): Promise<SearchInternetToolOutput> => {
      console.log(
        `[Tool:searchInternet] 🔎 AI Agent kích hoạt Tool: query="${input.query}", depth="${input.searchDepth || 'basic'}", topic="general"`,
      );
      const response = await callback({
        ...input,
        topic: 'general',
      });

      const mappedResults: SearchInternetResultItem[] = (
        response.results || []
      ).map((r) => {
        let citationId = 'w1';
        if (tracker && typeof tracker.allocateWebCitation === 'function') {
          citationId = tracker.allocateWebCitation({
            title: r.title,
            url: r.url,
            domain: r.domain,
            favicon: r.favicon,
            publishedDate: r.publishedDate,
            previewSnippet: r.previewSnippet || r.contentSnippet,
          });
        }

        return {
          citationId,
          title: r.title,
          url: r.url,
          domain: r.domain,
          favicon: r.favicon,
          publishedDate: r.publishedDate,
          contentSnippet: r.contentSnippet,
          previewSnippet: r.previewSnippet,
        };
      });

      const mappedImages: SearchInternetImageItem[] = [];
      if (input.includeImages && Array.isArray(response.images)) {
        for (let idx = 0; idx < response.images.length; idx += 1) {
          const img = response.images[idx];
          if (!img?.url || !/^https:\/\//i.test(img.url)) continue;

          if (tracker && typeof tracker.allocateWebImage === 'function') {
            const allocated = tracker.allocateWebImage({
              url: img.url,
              domain: img.domain,
              description: img.description,
            });
            mappedImages.push({
              imageRef: allocated.imageRef,
              url: img.url,
              domain: img.domain,
              ...(img.description ? { description: img.description } : {}),
            });
          } else {
            mappedImages.push({
              imageRef: `webimg${idx + 1}`,
              url: img.url,
              domain: img.domain,
              ...(img.description ? { description: img.description } : {}),
            });
          }
        }
      }

      console.log(
        `[Tool:searchInternet] 🎯 Hoàn tất thực thi Tool cho query="${input.query}": Cấp phát ${mappedResults.length} mã trích dẫn (${mappedResults.map((r) => `[${r.citationId}]: ${r.domain}`).join(', ')}), ${mappedImages.length} ảnh web`,
      );

      const output: SearchInternetToolOutput = {
        query: response.query,
        totalResults: mappedResults.length,
        results: mappedResults,
        ...(mappedImages.length > 0 ? { images: mappedImages } : {}),
        message: response.message,
        ...(response.error ? { error: true } : {}),
      };

      if (toolCallId && tracker) {
        tracker.recordOutput(
          toolCallId,
          'searchInternet',
          output,
          toSearchInternetLightweightOutput(output),
        );
      }

      return output;
    },
    toModelOutput: ({ output }) => {
      const typedOutput = output as SearchInternetToolOutput;
      if (!typedOutput.results || typedOutput.results.length === 0) {
        return {
          type: 'text',
          value:
            typedOutput.message ||
            `Không tìm thấy kết quả Internet nào cho truy vấn: "${typedOutput.query}".`,
        };
      }

      const itemsText = typedOutput.results
        .map(
          (r) =>
            `- [Nguồn Web [${r.citationId}] | Tiêu đề: "${r.title}" | Tên miền: ${r.domain} | URL: ${r.url}${r.publishedDate ? ` | Ngày đăng: ${r.publishedDate}` : ''}]:\n  ${r.contentSnippet}`,
        )
        .join('\n\n');

      const imagesText =
        typedOutput.images && typedOutput.images.length > 0
          ? `\n\n[Hình ảnh từ Internet — chỉ chèn ảnh thực sự liên quan bằng ![Mô tả ngắn](studymate-asset:webimgX):]\n${typedOutput.images
              .map(
                (img) =>
                  `- [${img.imageRef}] (${img.domain}${img.description ? ` — "${img.description}"` : ''})`,
              )
              .join('\n')}`
          : '';

      return {
        type: 'text',
        value: `[Kết quả tìm kiếm Internet cho truy vấn: "${typedOutput.query}"] (${typedOutput.results.length} nguồn):\n${itemsText}${imagesText}`,
      };
    },
  });
}
