import type { en as aiEn } from "@blocknote/xl-ai/locales";

/**
 * Bộ từ điển tiếng Việt đầy đủ cho @blocknote/xl-ai (Menu AI, Toolbar AI, Slash Menu & Trạng thái).
 */
export const aiVi: typeof aiEn = {
  formatting_toolbar: {
    ai: {
      tooltip: "Chỉnh sửa với AI",
    },
  },
  slash_menu: {
    ai: {
      title: "Hỏi AI",
      subtext: "Viết nội dung bằng AI",
      aliases: [
        "ai",
        "hoi ai",
        "tri tue nhan tao",
        "tro ly",
        "viet",
        "assistant",
        "generate",
      ],
      group: "AI",
    },
  },
  ai_default_commands: {
    continue_writing: {
      title: "Viết tiếp",
      aliases: undefined,
    },
    summarize: {
      title: "Tóm tắt",
      aliases: undefined,
    },
    add_action_items: {
      title: "Thêm đầu việc cần làm",
      aliases: undefined,
    },
    write_anything: {
      title: "Viết bất kỳ nội dung nào…",
      aliases: undefined,
      prompt_placeholder: "Viết về ",
    },
    simplify: {
      title: "Diễn đạt đơn giản hơn",
      aliases: undefined,
    },
    translate: {
      title: "Dịch sang ngôn ngữ khác…",
      aliases: undefined,
      prompt_placeholder: "Dịch sang ",
    },
    fix_spelling: {
      title: "Sửa chính tả & ngữ pháp",
      aliases: undefined,
    },
    improve_writing: {
      title: "Cải thiện câu chữ",
      aliases: undefined,
    },
  },
  ai_menu: {
    input_placeholder: "Nhập yêu cầu cho AI…",
    status: {
      thinking: "Đang suy nghĩ…",
      editing: "Đang chỉnh sửa…",
      error: "Rất tiếc! Đã xảy ra lỗi khi xử lý yêu cầu AI",
    },
    actions: {
      accept: {
        title: "Chấp nhận",
        aliases: undefined,
      },
      retry: {
        title: "Thử lại",
        aliases: undefined,
      },
      cancel: {
        title: "Hủy",
        aliases: undefined,
      },
      revert: {
        title: "Hoàn tác",
        aliases: undefined,
      },
    },
  },
};
