"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Howl } from "howler";
import {
  AlertTriangle,
  Check,
  ChevronDown,
  Languages,
  Loader2,
  Pause,
  Play,
  Square,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import {
  FloatingActionMenu,
  FloatingActionMenuItem,
  computeFloatingMenuPosition,
  type FloatingMenuPosition,
} from "@/components/ui";

interface SummaryTtsPlayerProps {
  blocks: unknown[];
  title?: string;
  isOpen: boolean;
  onClose: () => void;
}

interface EdgeVoice {
  id: string;
  name: string;
  locale: "vi-VN" | "en-US";
}

const EDGE_VOICES: EdgeVoice[] = [
  { id: "vi-VN-HoaiMyNeural", name: "Hoài My (Nữ)", locale: "vi-VN" },
  { id: "vi-VN-NamMinhNeural", name: "Nam Minh (Nam)", locale: "vi-VN" },
  { id: "en-US-AriaNeural", name: "Aria (Nữ)", locale: "en-US" },
  { id: "en-US-GuyNeural", name: "Guy (Nam)", locale: "en-US" },
];

const SPEED_OPTIONS = [0.8, 1.0, 1.25, 1.5, 1.75];

function formatTtsErrorMessage(err: unknown): string {
  if (!(err instanceof Error)) {
    return "Không thể tổng hợp giọng đọc. Vui lòng thử lại sau.";
  }

  const msg = err.message.trim();
  const lower = msg.toLowerCase();

  if (
    err.name === "TypeError" ||
    lower.includes("failed to fetch") ||
    lower.includes("networkerror") ||
    lower.includes("load failed") ||
    lower.includes("err_internet_disconnected")
  ) {
    return "Không thể kết nối đến dịch vụ đọc giọng nói. Vui lòng kiểm tra kết nối mạng hoặc thử lại sau.";
  }

  if (
    err.name === "AbortError" ||
    lower.includes("timeout") ||
    lower.includes("timed out")
  ) {
    return "Yêu cầu tổng hợp giọng đọc đã quá thời gian chờ. Vui lòng thử lại.";
  }

  // Nếu API đã trả thông điệp tiếng Việt / hữu ích (không phải chuỗi lỗi JS thuần tiếng Anh), giữ nguyên
  if (msg && !/^[a-zA-Z0-9\s:._-]+$/.test(msg)) {
    return msg;
  }

  return "Không thể tổng hợp giọng đọc. Vui lòng thử lại sau.";
}

export default function SummaryTtsPlayer({
  blocks,
  title,
  isOpen,
  onClose,
}: SummaryTtsPlayerProps) {
  const [isPlaying, setIsPlaying] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [rate, setRate] = useState(1);
  const [volume, setVolume] = useState(1);
  const [selectedVoice, setSelectedVoice] = useState<EdgeVoice>(EDGE_VOICES[0]);
  const [voiceMenuPos, setVoiceMenuPos] = useState<FloatingMenuPosition | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [duration, setDuration] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);

  const howlRef = useRef<Howl | null>(null);
  const soundIdRef = useRef<number | null>(null);
  const objectUrlRef = useRef<string | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const progressIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const extractFullText = useCallback((): string => {
    const parts: string[] = [];
    if (title) parts.push(title);

    const inlineText = (item: unknown): string => {
      if (typeof item === "string") return item;
      if (!item || typeof item !== "object") return "";
      const record = item as Record<string, unknown>;
      if (typeof record.text === "string") return record.text;
      if (typeof record.content === "string") return record.content;
      return "";
    };

    const extractBlock = (block: unknown): void => {
      if (!block || typeof block !== "object") return;
      const record = block as Record<string, unknown>;

      if (record.type === "table") {
        const content = record.content as { rows?: unknown[] } | undefined;
        const rows = content?.rows ?? (record.rows as unknown[] | undefined);
        if (Array.isArray(rows)) {
          for (const row of rows) {
            if (!row || typeof row !== "object") continue;
            const cells = (row as Record<string, unknown>).cells;
            if (!Array.isArray(cells)) continue;
            for (const cell of cells) {
              if (Array.isArray(cell)) {
                const text = cell.map(inlineText).join("").trim();
                if (text) parts.push(text);
              } else if (typeof cell === "string" && cell.trim()) {
                parts.push(cell.trim());
              }
            }
          }
        }
      } else if (Array.isArray(record.content)) {
        const text = record.content.map(inlineText).join("").trim();
        if (text) parts.push(text);
      } else if (typeof record.content === "string" && record.content.trim()) {
        parts.push(record.content.trim());
      }

      if (Array.isArray(record.children)) {
        record.children.forEach(extractBlock);
      }
    };

    if (Array.isArray(blocks)) blocks.forEach(extractBlock);
    return parts.join(". ").trim().slice(0, 12000);
  }, [blocks, title]);

  const fullText = useMemo(() => extractFullText(), [extractFullText]);

  const clearProgressInterval = useCallback(() => {
    if (progressIntervalRef.current) {
      clearInterval(progressIntervalRef.current);
      progressIntervalRef.current = null;
    }
  }, []);

  const stopSpeech = useCallback((resetPosition = true) => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    clearProgressInterval();

    if (howlRef.current) {
      howlRef.current.stop();
      howlRef.current.unload();
      howlRef.current = null;
    }
    soundIdRef.current = null;

    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }

    setIsPlaying(false);
    setIsPaused(false);
    setIsLoading(false);
    if (resetPosition) {
      setCurrentTime(0);
      setDuration(0);
    }
  }, [clearProgressInterval]);

  const startProgressUpdates = useCallback(() => {
    clearProgressInterval();
    progressIntervalRef.current = setInterval(() => {
      const howl = howlRef.current;
      const id = soundIdRef.current;
      if (!howl || id === null) return;
      const seek = howl.seek(id);
      if (typeof seek === "number") setCurrentTime(seek);
    }, 250);
  }, [clearProgressInterval]);

  const unloadCurrentAudio = useCallback(() => {
    stopSpeech(true);
  }, [stopSpeech]);

  useEffect(() => {
    if (!isOpen) stopSpeech(true);
  }, [isOpen, stopSpeech]);

  useEffect(() => {
    unloadCurrentAudio();
  }, [fullText, unloadCurrentAudio]);

  useEffect(() => {
    const handlePageHide = () => stopSpeech(true);
    window.addEventListener("pagehide", handlePageHide);
    return () => {
      window.removeEventListener("pagehide", handlePageHide);
      stopSpeech(true);
    };
  }, [stopSpeech]);

  const synthesizeAndPlay = useCallback(async (voice = selectedVoice, nextRate = rate) => {
    if (!fullText) {
      setError("Ghi chú không có nội dung để đọc.");
      return;
    }

    unloadCurrentAudio();
    setError(null);
    setIsLoading(true);

    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      console.info(
        `[TTS] Synthesis started | voice=${voice.id} | textLength=${fullText.length}`,
      );
      const response = await fetch("/api/tts/synthesize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: fullText,
          voice: voice.id,
          volume: Math.round(volume * 100),
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        let message = "Không thể tổng hợp giọng đọc.";
        let retryable = false;
        try {
          const body = await response.json();
          if (typeof body.error === "string") message = body.error;
          retryable = body.retryable === true;
        } catch {
          // Keep the generic message.
        }
        console.warn(
          `[TTS] Synthesis failed | voice=${voice.id} | status=${response.status} | retryable=${retryable} | message=${message}`,
        );
        throw new Error(message);
      }

      const audio = await response.blob();
      console.info(
        `[TTS] Audio received | voice=${voice.id} | bytes=${audio.size} | type=${audio.type}`,
      );
      const objectUrl = URL.createObjectURL(audio);
      objectUrlRef.current = objectUrl;

      const howl = new Howl({
        src: [objectUrl],
        format: ["mp3"],
        html5: false,
        preload: true,
        volume,
        rate: nextRate,
        onload: () => {
          const loadedDuration = howl.duration();
          console.info(
            `[TTS] Audio loaded | voice=${voice.id} | duration=${loadedDuration}`,
          );
          setDuration(Number.isFinite(loadedDuration) ? loadedDuration : 0);
          const id = howl.play();
          soundIdRef.current = id;
          setIsLoading(false);
          setIsPlaying(true);
          setIsPaused(false);
          startProgressUpdates();
        },
        onplay: () => {
          setIsLoading(false);
          setIsPlaying(true);
          setIsPaused(false);
        },
        onpause: () => {
          setIsPlaying(false);
          setIsPaused(true);
          clearProgressInterval();
        },
        onstop: () => {
          setIsPlaying(false);
          clearProgressInterval();
        },
        onend: () => {
          setIsPlaying(false);
          setIsPaused(false);
          setCurrentTime(0);
          clearProgressInterval();
        },
        onloaderror: (_id, loadError) => {
          setIsLoading(false);
          const message = String(loadError ?? "lỗi không xác định");
          console.warn(
            `[TTS] Audio load failed | voice=${voice.id} | error=${message}`,
          );
          setError("Không thể tải tệp âm thanh. Vui lòng thử lại sau.");
        },
        onplayerror: (_id, playError) => {
          setIsLoading(false);
          const message = String(playError ?? "lỗi không xác định");
          console.warn(
            `[TTS] Audio playback failed | voice=${voice.id} | error=${message}`,
          );
          setError("Không thể phát âm thanh trên trình duyệt lúc này.");
        },
      });

      howlRef.current = howl;
    } catch (synthesisError) {
      if (controller.signal.aborted) return;
      setIsLoading(false);
      setError(formatTtsErrorMessage(synthesisError));
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
    }
  }, [
    clearProgressInterval,
    fullText,
    rate,
    selectedVoice,
    startProgressUpdates,
    unloadCurrentAudio,
    volume,
  ]);

  const handlePlay = () => {
    if (howlRef.current && soundIdRef.current !== null) {
      if (isPaused) {
        howlRef.current.play(soundIdRef.current);
        startProgressUpdates();
        return;
      }
      howlRef.current.play();
      return;
    }
    void synthesizeAndPlay();
  };

  const handlePause = () => {
    if (howlRef.current && soundIdRef.current !== null) {
      howlRef.current.pause(soundIdRef.current);
    }
  };

  const handleCycleRate = () => {
    const index = SPEED_OPTIONS.indexOf(rate);
    const nextRate =
      index >= 0 && index < SPEED_OPTIONS.length - 1
        ? SPEED_OPTIONS[index + 1]
        : SPEED_OPTIONS[0];
    setRate(nextRate);
    if (howlRef.current && soundIdRef.current !== null) {
      howlRef.current.rate(nextRate, soundIdRef.current);
    }
  };

  const handleSeek = (seconds: number) => {
    if (!howlRef.current || soundIdRef.current === null) return;
    howlRef.current.seek(seconds, soundIdRef.current);
    setCurrentTime(seconds);
  };

  const handleVolume = (nextVolume: number) => {
    setVolume(nextVolume);
    if (howlRef.current) howlRef.current.volume(nextVolume);
  };

  const handleSelectVoice = (voice: EdgeVoice) => {
    setSelectedVoice(voice);
    setVoiceMenuPos(null);
    unloadCurrentAudio();
  };

  const handleToggleVoiceMenu = (event: React.MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    if (voiceMenuPos) {
      setVoiceMenuPos(null);
      return;
    }
    const rect = event.currentTarget.getBoundingClientRect();
    const pos = computeFloatingMenuPosition(rect, {
      menuWidth: 288,
      menuHeight: 244,
      gap: 10,
    });
    // Neo ngay phía trên nút chọn giọng vì player đặt ở sát mép dưới vùng soạn thảo
    setVoiceMenuPos({
      top: Math.max(8, Math.min(rect.top - 252, window.innerHeight - 268)),
      left: Math.max(8, Math.min(pos.left, window.innerWidth - 296)),
      originClass: "origin-bottom-right",
    });
  };

  if (!isOpen) return null;

  const formatTime = (seconds: number) => {
    if (!Number.isFinite(seconds)) return "0:00";
    const minutes = Math.floor(seconds / 60);
    const remaining = Math.floor(seconds % 60);
    return `${minutes}:${remaining.toString().padStart(2, "0")}`;
  };

  return (
    <div
      className="apple-liquid-glass absolute bottom-[calc(max(1.125rem,env(safe-area-inset-bottom))+3.5rem)] xl:bottom-[max(1.25rem,env(safe-area-inset-bottom))] left-1/2 z-30 flex w-max max-w-[calc(100%-1.5rem)] xl:max-w-[calc(100%-22rem)] -translate-x-1/2 flex-wrap sm:flex-nowrap items-center justify-center gap-1.5 sm:gap-2 rounded-2xl px-3 py-2 text-text-primary shadow-2xl"
      role="region"
      aria-label="Trình đọc nội dung ghi chú"
    >
      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-indigo-50 text-indigo-600 dark:bg-indigo-950/50 dark:text-indigo-400">
        {isLoading ? (
          <Loader2
            aria-hidden="true"
            className="h-4 w-4 animate-spin motion-reduce:animate-none"
          />
        ) : isPlaying ? (
          <div className="flex h-3.5 items-center gap-0.5 px-0.5" aria-hidden="true">
            <span className="h-3 w-0.5 animate-bounce motion-reduce:animate-none rounded-full bg-indigo-600 [animation-delay:-0.3s] dark:bg-indigo-400" />
            <span className="h-3.5 w-0.5 animate-bounce motion-reduce:animate-none rounded-full bg-indigo-600 [animation-delay:-0.15s] dark:bg-indigo-400" />
            <span className="h-2.5 w-0.5 animate-bounce motion-reduce:animate-none rounded-full bg-indigo-600 dark:bg-indigo-400" />
          </div>
        ) : (
          <Volume2 aria-hidden="true" className="h-4 w-4" />
        )}
      </div>

      {isPlaying ? (
        <button
          type="button"
          onClick={handlePause}
          aria-label="Tạm dừng đọc ghi chú"
          title="Tạm dừng đọc"
          className="flex h-10 w-10 sm:h-8 sm:w-8 shrink-0 items-center justify-center rounded-full bg-[#4F46E5] text-white shadow-xs transition-[background-color,transform] duration-150 motion-reduce:transition-none hover:bg-[#4338CA] active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer"
        >
          <Pause aria-hidden="true" className="h-4 w-4 fill-white" />
        </button>
      ) : (
        <button
          type="button"
          onClick={handlePlay}
          aria-label={isPaused ? "Tiếp tục đọc ghi chú" : "Bắt đầu đọc ghi chú"}
          title={isPaused ? "Tiếp tục đọc" : "Bắt đầu đọc ghi chú"}
          disabled={isLoading}
          className="flex h-10 w-10 sm:h-8 sm:w-8 shrink-0 items-center justify-center rounded-full bg-[#4F46E5] text-white shadow-xs transition-[background-color,transform] duration-150 motion-reduce:transition-none hover:bg-[#4338CA] active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
        >
          <Play aria-hidden="true" className="h-4 w-4 translate-x-0.5 fill-white" />
        </button>
      )}

      {(isPlaying || isPaused) && (
        <button
          type="button"
          onClick={() => stopSpeech(true)}
          aria-label="Dừng và đọc lại từ đầu"
          title="Dừng và đọc lại từ đầu"
          className="flex h-10 w-10 sm:h-8 sm:w-8 shrink-0 items-center justify-center rounded-full text-text-muted transition-colors motion-reduce:transition-none hover:bg-bg-subtle hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer"
        >
          <Square aria-hidden="true" className="h-3 w-3 fill-current" />
        </button>
      )}

      {duration > 0 && (
        <div className="hidden items-center gap-1.5 sm:flex shrink-0">
          <span className="w-8 text-right text-[10px] tabular-nums text-text-muted">
            {formatTime(currentTime)}
          </span>
          <input
            type="range"
            min={0}
            max={duration}
            step={0.1}
            value={Math.min(currentTime, duration)}
            onChange={(event) => handleSeek(Number(event.target.value))}
            aria-label="Vị trí phát"
            className="h-1 w-24 cursor-pointer accent-indigo-600"
          />
          <span className="w-8 text-[10px] tabular-nums text-text-muted">
            {formatTime(duration)}
          </span>
        </div>
      )}

      <button
        type="button"
        onClick={handleCycleRate}
        aria-label={`Tốc độ đọc ${rate}x, nhấn để thay đổi`}
        title="Đổi tốc độ đọc"
        className="flex h-9 sm:h-auto shrink-0 items-center rounded-full bg-bg-subtle/90 px-2.5 py-1 text-xs font-bold tabular-nums text-text-primary transition-colors motion-reduce:transition-none hover:bg-indigo-50 hover:text-indigo-600 dark:hover:bg-indigo-950/40 dark:hover:text-indigo-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer"
      >
        {rate}x
      </button>

      <button
        type="button"
        onClick={() => handleVolume(volume === 0 ? 1 : 0)}
        aria-label={volume === 0 ? "Bật âm thanh" : "Tắt âm thanh"}
        title={volume === 0 ? "Bật âm thanh" : "Tắt âm thanh"}
        className="flex h-10 w-10 sm:h-8 sm:w-8 shrink-0 items-center justify-center rounded-full text-text-muted transition-colors motion-reduce:transition-none hover:bg-bg-subtle hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer"
      >
        {volume === 0 ? (
          <VolumeX aria-hidden="true" className="h-4 w-4" />
        ) : (
          <Volume2 aria-hidden="true" className="h-4 w-4" />
        )}
      </button>

      <input
        type="range"
        min={0}
        max={1}
        step={0.05}
        value={volume}
        onChange={(event) => handleVolume(Number(event.target.value))}
        aria-label="Âm lượng"
        className="hidden h-1 w-16 cursor-pointer accent-indigo-600 md:block"
      />

      <button
        type="button"
        data-menu-trigger="true"
        onClick={handleToggleVoiceMenu}
        aria-haspopup="menu"
        aria-expanded={Boolean(voiceMenuPos)}
        aria-label={`Chọn giọng đọc, hiện tại ${selectedVoice.name}`}
        className={`flex h-9 sm:h-auto max-w-[165px] shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer ${
          selectedVoice.locale === "en-US"
            ? "border-blue-200 bg-blue-50/90 text-blue-800 dark:border-blue-800/50 dark:bg-blue-950/40 dark:text-blue-300"
            : "border-emerald-200 bg-emerald-50/90 text-emerald-800 dark:border-emerald-800/50 dark:bg-emerald-950/40 dark:text-emerald-300"
        }`}
      >
        <Languages aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
        <span className="truncate">{selectedVoice.name}</span>
        <ChevronDown aria-hidden="true" className="h-3 w-3 shrink-0" />
      </button>

      <FloatingActionMenu
        isOpen={Boolean(voiceMenuPos)}
        position={voiceMenuPos}
        onClose={() => setVoiceMenuPos(null)}
        widthClass="w-72"
        ariaLabel="Chọn giọng đọc TTS"
      >
        <div className="max-h-[min(240px,calc(100dvh-2rem))] overflow-y-auto overscroll-contain">
          {(["vi-VN", "en-US"] as const).map((locale) => (
            <div key={locale} className="py-1">
              <div className="px-2.5 py-1 text-[11px] font-bold text-text-muted">
                {locale === "vi-VN" ? "Tiếng Việt (Edge Neural)" : "Tiếng Anh (Edge Neural)"}
              </div>
              {EDGE_VOICES.filter((voice) => voice.locale === locale).map((voice) => (
                <FloatingActionMenuItem
                  key={voice.id}
                  onClick={() => handleSelectVoice(voice)}
                  icon={
                    selectedVoice.id === voice.id ? (
                      <Check aria-hidden="true" className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
                    ) : (
                      <Languages aria-hidden="true" className="h-3.5 w-3.5 text-text-muted" />
                    )
                  }
                >
                  {voice.name}
                </FloatingActionMenuItem>
              ))}
            </div>
          ))}
        </div>
      </FloatingActionMenu>

      {error && (
        <div
          role="alert"
          className="absolute bottom-full mb-3 flex max-w-sm items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 shadow-lg dark:border-rose-900/50 dark:bg-rose-950/80 dark:text-rose-200"
        >
          <AlertTriangle aria-hidden="true" className="h-4 w-4 shrink-0" />
          <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{error}</span>
          <button
            type="button"
            onClick={() => setError(null)}
            aria-label="Đóng thông báo lỗi đọc giọng nói"
            className="ml-1 shrink-0 rounded-full p-1 hover:bg-rose-500/15 cursor-pointer"
          >
            <X aria-hidden="true" className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      <button
        type="button"
        onClick={() => {
          stopSpeech(true);
          onClose();
        }}
        aria-label="Đóng trình đọc giọng nói"
        title="Đóng trình đọc"
        className="flex h-10 w-10 sm:h-8 sm:w-8 shrink-0 items-center justify-center rounded-full text-text-muted transition-colors motion-reduce:transition-none hover:bg-bg-subtle hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer"
      >
        <X aria-hidden="true" className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
