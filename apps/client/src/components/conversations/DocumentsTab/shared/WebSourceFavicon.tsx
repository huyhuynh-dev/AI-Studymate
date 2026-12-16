"use client";

import React, { useMemo, useState } from "react";
import { Globe } from "lucide-react";
import type { DocumentItem } from "@/types";
import { getWebSourceFaviconCandidates } from "@/lib/web-source-url.helper";

export interface WebSourceFaviconProps {
  doc: Pick<
    DocumentItem,
    "id" | "source_url" | "canonical_url" | "source_meta" | "doc_metadata"
  >;
  className?: string;
}

function FaviconImageWithFallback({
  candidates,
  className = "",
}: {
  candidates: ReadonlyArray<string>;
  className?: string;
}) {
  const [attemptIndex, setAttemptIndex] = useState(0);
  const currentSrc = candidates[attemptIndex];

  return (
    <div
      aria-hidden="true"
      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-black/[0.06] dark:border-white/[0.1] bg-gradient-to-b from-white to-neutral-50/90 dark:from-white/[0.08] dark:to-white/[0.03] shadow-[0_1px_2px_rgba(15,23,42,0.05)] ${className}`}
    >
      {currentSrc ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={currentSrc}
          alt=""
          width={20}
          height={20}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setAttemptIndex((prev) => prev + 1)}
          className="h-5 w-5 rounded-[5px] object-contain"
        />
      ) : (
        <Globe className="h-4.5 w-4.5 text-sky-600 dark:text-sky-400" />
      )}
    </div>
  );
}

/**
 * Hiển thị favicon sắc nét theo phong cách Apple squircle với cơ chế fallback đa tầng.
 */
export function WebSourceFavicon({ doc, className }: WebSourceFaviconProps) {
  const candidates = useMemo(
    () => getWebSourceFaviconCandidates(doc),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [doc.id, doc.source_url, doc.canonical_url, doc.source_meta, doc.doc_metadata],
  );
  const candidateKey = `${doc.id}:${candidates[0] ?? "none"}`;

  return (
    <FaviconImageWithFallback
      key={candidateKey}
      candidates={candidates}
      className={className}
    />
  );
}
