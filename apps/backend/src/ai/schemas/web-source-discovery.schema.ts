import { z } from 'zod';

export const webSourceDiscoveryPlanSchema = z.strictObject({
  useAcademicApis: z
    .boolean()
    .describe(
      'true nếu truy vấn liên quan tới nghiên cứu khoa học, bài báo (paper), thuật toán, lý thuyết chuyên sâu hoặc người dùng chọn phạm vi Học thuật; false nếu chủ yếu tìm tài liệu web tổng hợp/hướng dẫn thực hành thông thường.',
    ),
  academicQuery: z
    .string()
    .describe(
      'Truy vấn tiếng Anh ngắn gọn, giàu thuật ngữ học thuật để tìm kiếm trên arXiv và Semantic Scholar (rỗng nếu useAcademicApis = false).',
    ),
  webQueries: z
    .array(z.string())
    .describe(
      'Danh sách từ 2 đến 3 truy vấn tìm kiếm Internet tối ưu cho Tavily Search (kết hợp tiếng Việt và/hoặc tiếng Anh phù hợp ngữ cảnh học tập).',
    ),
  preferredDomains: z
    .array(z.string())
    .describe(
      'Tối đa 5 tên miền uy tín gợi ý ưu tiên cho chủ đề này (ví dụ: arxiv.org, react.dev, developer.mozilla.org).',
    ),
  reasoningSummary: z
    .string()
    .describe(
      'Mô tả ngắn 1 câu bằng tiếng Việt giải thích chiến lược tìm kiếm vừa lập (hiển thị gọn cho người học).',
    ),
});

export type WebSourceDiscoveryPlanOutput = z.infer<
  typeof webSourceDiscoveryPlanSchema
>;
