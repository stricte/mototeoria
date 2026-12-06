import {
  AlertTriangle,
  CheckCircle2,
  ImageOff,
  Maximize2,
  Play,
  RefreshCw,
  Video,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import {
  type ExamQuestionPhase,
  isVideoQuestion,
} from "../../../shared/exam-core";
import { resolveMediaUrl } from "../../lib/catalog";
import type { Question } from "../../types";

interface ExamMediaStageProps {
  question: Question;
  phase: ExamQuestionPhase;
  phaseRemainingSec: number;
  isBuffering: boolean;
  onStartEarly: () => void;
  onVideoEnded: () => void;
  onBufferingChange: (isBuffering: boolean) => void;
}

export function ExamMediaStage({
  question,
  phase,
  phaseRemainingSec,
  isBuffering,
  onStartEarly,
  onVideoEnded,
  onBufferingChange,
}: ExamMediaStageProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hasEndedRef = useRef(false);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [hasError, setHasError] = useState(false);
  const [isZoomed, setIsZoomed] = useState(false);

  const isVideo = isVideoQuestion(question);
  const baseUrl = resolveMediaUrl(question.media);
  const mediaUrl = baseUrl
    ? reloadNonce > 0
      ? `${baseUrl}?retry=${reloadNonce}`
      : baseUrl
    : null;

  // Reset local media state whenever question changes
  useEffect(() => {
    hasEndedRef.current = false;
    setReloadNonce(0);
    setHasError(false);
    setIsZoomed(false);
  }, [question.id]);

  // Trigger automatic one-time video playback when entering "playing" phase
  useEffect(() => {
    if (!isVideo || !mediaUrl) return;
    if (phase !== "playing") return;

    const video = videoRef.current;
    if (!video) return;

    hasEndedRef.current = false;
    onBufferingChange(true);

    let cancelled = false;
    const startPlayback = async () => {
      try {
        video.currentTime = 0;
      } catch {
        // Ignore seek errors before metadata is loaded
      }
      try {
        await video.play();
        if (!cancelled && video.readyState >= 3) {
          onBufferingChange(false);
        }
      } catch {
        // Autoplay might still need buffered data; onCanPlay / retry will handle it
      }
    };

    startPlayback();

    return () => {
      cancelled = true;
    };
  }, [isVideo, mediaUrl, onBufferingChange, phase, question.id, reloadNonce]);

  // Pause buffering flag when entering reading or when question has no media
  useEffect(() => {
    if (phase === "reading" || !mediaUrl) {
      onBufferingChange(false);
    }
  }, [mediaUrl, onBufferingChange, phase, question.id]);

  // Trigger buffering state while a photo loads in answering phase
  useEffect(() => {
    if (!mediaUrl || isVideo || phase !== "answering") return;
    onBufferingChange(true);
  }, [isVideo, mediaUrl, onBufferingChange, phase, question.id, reloadNonce]);

  const handleRetry = () => {
    setHasError(false);
    onBufferingChange(true);
    setReloadNonce((n) => n + 1);
  };

  if (!mediaUrl) {
    if (phase === "reading") {
      return (
        <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-slate-800 bg-slate-900/80 px-4 py-6 text-center">
          <div className="flex items-center gap-2 text-xs text-slate-300">
            <ImageOff className="h-4 w-4 text-slate-400" />
            <span>Pytanie bez zdjęcia ani filmu — zapoznaj się z treścią</span>
          </div>
          <button
            type="button"
            onClick={onStartEarly}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-amber-500 px-5 py-2 text-sm font-bold text-slate-950 shadow-md transition active:scale-95 hover:bg-amber-400"
          >
            <Play className="h-4 w-4 fill-current" />
            <span>START · Przejdź do odpowiedzi ({phaseRemainingSec} s)</span>
          </button>
        </div>
      );
    }

    return (
      <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-800/90 bg-slate-900/60 px-4 py-3 text-xs text-slate-400">
        <ImageOff className="h-4 w-4 text-slate-500" />
        <span>Pytanie bez zdjęcia ani filmu</span>
      </div>
    );
  }

  return (
    <>
      <div className="relative overflow-hidden rounded-2xl border border-slate-800 bg-black shadow-lg">
        <div className="relative flex aspect-video max-h-[38vh] w-full items-center justify-center bg-black">
          {isVideo ? (
            <video
              key={`${question.id}-${reloadNonce}`}
              ref={videoRef}
              src={mediaUrl}
              playsInline
              muted
              preload="auto"
              disablePictureInPicture
              controlsList="nodownload noplaybackrate nofullscreen"
              onPlaying={() => {
                if (phase === "playing") {
                  onBufferingChange(false);
                }
              }}
              onCanPlay={() => {
                if (phase === "playing") {
                  const video = videoRef.current;
                  if (video && video.paused && !hasEndedRef.current) {
                    video.play().catch(() => {});
                  }
                }
              }}
              onWaiting={() => {
                if (phase === "playing") {
                  onBufferingChange(true);
                }
              }}
              onStalled={() => {
                if (phase === "playing") {
                  onBufferingChange(true);
                }
              }}
              onEnded={() => {
                if (hasEndedRef.current) return;
                hasEndedRef.current = true;
                onBufferingChange(false);
                onVideoEnded();
              }}
              onError={() => {
                setHasError(true);
                onBufferingChange(true);
              }}
              className={`h-full w-full object-contain transition-opacity duration-150 ${
                phase === "reading" ? "opacity-0" : "opacity-100"
              }`}
            />
          ) : (
            phase !== "reading" &&
            !hasError && (
              <button
                type="button"
                onClick={() => setIsZoomed(true)}
                className="group relative flex h-full w-full items-center justify-center focus:outline-none"
                aria-label="Powiększ zdjęcie"
              >
                <img
                  key={`${question.id}-${reloadNonce}`}
                  src={mediaUrl}
                  alt={`Materiał do pytania ${question.id}`}
                  onLoad={() => onBufferingChange(false)}
                  onError={() => {
                    setHasError(true);
                    onBufferingChange(true);
                  }}
                  className="h-full w-full object-contain"
                />
                <span className="absolute right-2 bottom-2 inline-flex items-center gap-1 rounded-md bg-slate-950/75 px-2 py-1 text-[11px] text-slate-200 ring-1 ring-white/15">
                  <Maximize2 className="h-3 w-3" />
                  Powiększ
                </span>
              </button>
            )
          )}

          {/* Reading phase cover (WORD 20s reading stage before media reveal) */}
          {phase === "reading" && (
            <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-slate-950/95 p-4 text-center">
              <div className="inline-flex items-center gap-1.5 rounded-full border border-sky-500/30 bg-sky-500/10 px-3 py-1 text-[11px] font-semibold text-sky-300">
                <Video className="h-3.5 w-3.5" />
                <span>
                  {isVideo
                    ? "Film odtworzy się raz — bez pauzy i powtórki"
                    : "Zdjęcie pojawi się po kliknięciu START"}
                </span>
              </div>
              <p className="max-w-sm text-xs text-slate-300">
                Przeczytaj uważnie treść pytania poniżej. Możesz rozpocząć wcześniej lub poczekać{" "}
                <strong className="text-slate-100">{phaseRemainingSec} s</strong>.
              </p>
              <button
                type="button"
                onClick={onStartEarly}
                className="inline-flex min-h-[46px] items-center gap-2 rounded-xl bg-amber-500 px-6 py-2.5 text-sm font-bold text-slate-950 shadow-lg transition active:scale-95 hover:bg-amber-400"
              >
                <Play className="h-4 w-4 fill-current" />
                <span>START</span>
              </button>
            </div>
          )}

          {/* Buffering overlay — exam timers are paused while buffering */}
          {phase !== "reading" && isBuffering && !hasError && (
            <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-2 bg-slate-950/75 p-4 text-center backdrop-blur-xs">
              <div className="h-8 w-8 animate-spin rounded-full border-2 border-slate-600 border-t-amber-400" />
              <p className="text-xs font-medium text-slate-200">
                {isVideo ? "Ładowanie filmu…" : "Ładowanie zdjęcia…"}
              </p>
              <p className="text-[11px] text-slate-400">Czas egzaminu wstrzymany na czas pobierania</p>
            </div>
          )}

          {/* Media load error with retry (timer remains paused) */}
          {phase !== "reading" && hasError && (
            <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-2.5 bg-slate-950/90 p-4 text-center">
              <AlertTriangle className="h-6 w-6 text-amber-400" />
              <p className="text-xs font-medium text-slate-200">
                Nie udało się wczytać materiału (czas wstrzymany).
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={handleRetry}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-slate-950 active:scale-95"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>Spróbuj ponownie</span>
                </button>
                {isVideo && phase === "playing" && (
                  <button
                    type="button"
                    onClick={() => {
                      setHasError(false);
                      onBufferingChange(false);
                      onVideoEnded();
                    }}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-300"
                  >
                    Przejdź do odpowiedzi
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Status pill during playing / after video ended */}
          {isVideo && phase === "playing" && !isBuffering && !hasError && (
            <span className="pointer-events-none absolute top-2.5 left-2.5 z-10 inline-flex items-center gap-1.5 rounded-full bg-rose-600/90 px-2.5 py-1 text-[11px] font-semibold text-white shadow">
              <span className="h-2 w-2 animate-pulse rounded-full bg-white" />
              Odtwarzanie (1×)
            </span>
          )}
          {isVideo && phase === "answering" && !hasError && (
            <span className="pointer-events-none absolute top-2.5 left-2.5 z-10 inline-flex items-center gap-1 rounded-full bg-slate-950/80 px-2.5 py-1 text-[11px] font-medium text-slate-200 ring-1 ring-white/15">
              <CheckCircle2 className="h-3.5 w-3.5 text-amber-400" />
              Koniec filmu · wybierz odpowiedź
            </span>
          )}
        </div>
      </div>

      {isZoomed && !isVideo && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/95 p-3"
          onClick={() => setIsZoomed(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Powiększone zdjęcie pytania"
        >
          <button
            type="button"
            onClick={() => setIsZoomed(false)}
            className="absolute top-4 right-4 inline-flex h-11 w-11 items-center justify-center rounded-full bg-slate-900/90 text-slate-100 ring-1 ring-white/20"
            aria-label="Zamknij powiększenie"
          >
            <X className="h-5 w-5" />
          </button>
          <img
            src={mediaUrl}
            alt={`Powiększony materiał do pytania ${question.id}`}
            className="max-h-full max-w-full object-contain"
          />
        </div>
      )}
    </>
  );
}
