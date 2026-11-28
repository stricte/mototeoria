import { AlertTriangle, ImageOff, Maximize2, RefreshCw, X } from "lucide-react";
import { useEffect, useState } from "react";
import { resolveMediaUrl } from "../lib/catalog";

interface MediaViewerProps {
  questionId: string;
  mediaPath: string | null;
}

export function MediaViewer({ questionId, mediaPath }: MediaViewerProps) {
  const [reloadNonce, setReloadNonce] = useState(0);
  const [hasError, setHasError] = useState(false);
  const [isLoading, setIsLoading] = useState(Boolean(mediaPath));
  const [showSpinner, setShowSpinner] = useState(false);
  const [isZoomed, setIsZoomed] = useState(false);

  const baseUrl = resolveMediaUrl(mediaPath);
  const mediaUrl = baseUrl
    ? reloadNonce > 0
      ? `${baseUrl}?retry=${reloadNonce}`
      : baseUrl
    : null;

  useEffect(() => {
    setHasError(false);
    setIsLoading(Boolean(mediaPath));
    setShowSpinner(false);
    setIsZoomed(false);
    setReloadNonce(0);
  }, [questionId, mediaPath]);

  useEffect(() => {
    if (!isLoading || hasError) {
      setShowSpinner(false);
      return;
    }
    const timer = window.setTimeout(() => setShowSpinner(true), 180);
    return () => window.clearTimeout(timer);
  }, [hasError, isLoading, mediaUrl]);

  if (!mediaUrl) {
    return (
      <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-800/90 bg-slate-900/60 px-4 py-3 text-xs text-slate-400">
        <ImageOff className="h-4 w-4 text-slate-500" />
        <span>Pytanie bez zdjęcia ani filmu</span>
      </div>
    );
  }

  const isVideo = mediaUrl.split("?")[0].toLowerCase().endsWith(".mp4");

  return (
    <>
      <div className="relative overflow-hidden rounded-2xl border border-slate-800 bg-black shadow-lg">
        <div className="relative flex aspect-video max-h-[38vh] w-full items-center justify-center bg-black">
          {showSpinner && !hasError && (
            <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center bg-slate-950/60">
              <div className="h-7 w-7 animate-spin rounded-full border-2 border-slate-600 border-t-amber-400" />
            </div>
          )}

          {hasError ? (
            <div className="flex flex-col items-center gap-2 p-4 text-center">
              <AlertTriangle className="h-6 w-6 text-amber-400" />
              <p className="text-xs text-slate-300">
                Nie udało się wczytać materiału wideo/zdjęcia.
              </p>
              <button
                type="button"
                onClick={() => {
                  setHasError(false);
                  setIsLoading(true);
                  setReloadNonce((n) => n + 1);
                }}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-100 ring-1 ring-slate-700 active:scale-95"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Spróbuj ponownie</span>
              </button>
            </div>
          ) : isVideo ? (
            <video
              key={`${questionId}-${reloadNonce}`}
              src={mediaUrl}
              controls
              playsInline
              preload="metadata"
              onLoadedData={() => setIsLoading(false)}
              onCanPlay={() => setIsLoading(false)}
              onError={() => {
                setIsLoading(false);
                setHasError(true);
              }}
              className="h-full w-full object-contain"
            />
          ) : (
            <button
              type="button"
              onClick={() => setIsZoomed(true)}
              className="group relative flex h-full w-full items-center justify-center focus:outline-none"
              aria-label="Powiększ zdjęcie"
            >
              <img
                key={`${questionId}-${reloadNonce}`}
                src={mediaUrl}
                alt={`Materiał do pytania ${questionId}`}
                onLoad={() => setIsLoading(false)}
                onError={() => {
                  setIsLoading(false);
                  setHasError(true);
                }}
                className="h-full w-full object-contain"
              />
              <span className="absolute right-2 bottom-2 inline-flex items-center gap-1 rounded-md bg-slate-950/75 px-2 py-1 text-[11px] text-slate-200 ring-1 ring-white/15">
                <Maximize2 className="h-3 w-3" />
                Powiększ
              </span>
            </button>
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
            alt={`Powiększony materiał do pytania ${questionId}`}
            className="max-h-full max-w-full object-contain"
          />
        </div>
      )}
    </>
  );
}
