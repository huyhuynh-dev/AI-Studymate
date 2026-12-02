import { Plus } from "lucide-react";
import { StudyMateAiIcon } from "@/components/ui/StudyMateAiIcon";
import ConversationTabHeader from "@/components/conversations/ConversationTabHeader";
import { Button } from "../ui";

interface Props {
  count: number;
  query: string;
  onQuery: (v: string) => void;
  onCreateAi: () => void;
  onCreate: () => void;
}

export function DecksToolbar({ count, query, onQuery, onCreateAi, onCreate }: Props) {
  return (
    <ConversationTabHeader
      title="Bộ thẻ ghi nhớ"
      count={count}
      search={{
        value: query,
        onChange: onQuery,
        placeholder: "Tìm bộ thẻ…",
        ariaLabel: "Tìm bộ thẻ ghi nhớ",
      }}
      actions={
        <>
          <Button
            icon={<StudyMateAiIcon variant="simple" className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />}
            onClick={onCreateAi}
          >
            <span className="hidden sm:inline">Tạo bằng AI</span>
            <span className="sm:hidden">AI</span>
          </Button>
          <Button
            variant="primary"
            icon={<Plus aria-hidden="true" className="h-4 w-4 stroke-[2.5]" />}
            onClick={onCreate}
          >
            <span className="hidden sm:inline">Tạo bộ thẻ mới</span>
            <span className="sm:hidden">Tạo mới</span>
          </Button>
        </>
      }
    />
  );
}
