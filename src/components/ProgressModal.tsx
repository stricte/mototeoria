import { Download, HardDrive, Trash2, Upload, X } from "lucide-react";
import { useRef, useState } from "react";
import { formatTimestampPl } from "../lib/catalog";
import { MAX_IMPORT_FILE_BYTES } from "../lib/db";
import type { CatalogStats, ProgressExportV1, QuestionProgress } from "../types";

interface ProgressModalProps {
  isOpen: boolean;
  onClose: () => void;
  stats: CatalogStats;
  examHistoryCount?: number;
  examPassedCount?: number;
  recentProgress: QuestionProgress | null;
  storagePersisted: boolean;
  onExport: () => void;
  onParseImport: (text: string) => ProgressExportV1;
  onConfirmImport: (payload: ProgressExportV1, mode: "replace" | "merge") => Promise<void>;
  onResetAll: () => Promise<void>;
}

export function ProgressModal({
  isOpen,
  onClose,
  stats,
  examHistoryCount = 0,
  examPassedCount = 0,
  recentProgress,
  storagePersisted,
  onExport,
  onParseImport,
  onConfirmImport,
  onResetAll,
}: ProgressModalProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [pendingImport, setPendingImport] = useState<ProgressExportV1 | null>(null);
  const [importMode, setImportMode] = useState<"merge" | "replace">("merge");
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  if (!isOpen) return null;

  const accuracy =
    stats.answered > 0 ? Math.round((stats.correct / stats.answered) * 100) : 0;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setErrorMessage(null);
    setStatusMessage(null);
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      if (file.size > MAX_IMPORT_FILE_BYTES) {
        throw new Error("Wybrany plik jest zbyt duży (maksymalnie 2 MB).");
      }
      const text = await file.text();
      const parsed = onParseImport(text);
      setPendingImport(parsed);
    } catch (err) {
      setPendingImport(null);
      setErrorMessage(err instanceof Error ? err.message : "Błąd odczytu pliku.");
    } finally {
      e.target.value = "";
    }
  };

  const handleApplyImport = async () => {
    if (!pendingImport) return;
    setErrorMessage(null);
    try {
      await onConfirmImport(pendingImport, importMode);
      setStatusMessage(
        `Zaimportowano postęp (${pendingImport.progress.length} wpisów, tryb: ${
          importMode === "merge" ? "scalanie" : "zastąpienie"
        }).`
      );
      setPendingImport(null);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Nie udało się zapisać importu.");
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 backdrop-blur-xs sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Postęp nauki i kopia zapasowa"
    >
      <div className="flex max-h-[90vh] w-full max-w-lg flex-col rounded-t-3xl border border-slate-800 bg-slate-950 shadow-2xl sm:rounded-3xl">
        <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
          <h2 className="text-base font-semibold text-slate-100">
            Postęp nauki i kopia zapasowa
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-slate-900 text-slate-300 ring-1 ring-slate-800"
            aria-label="Zamknij"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-4 overflow-y-auto p-4 text-sm">
          <div className="grid grid-cols-2 gap-2.5">
            <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-3">
              <p className="text-xs text-slate-400">Rozwiązane</p>
              <p className="mt-0.5 text-lg font-bold text-slate-100">
                {stats.answered} / {stats.total}
              </p>
              <p className="text-[11px] text-slate-400">Skuteczność: {accuracy}%</p>
            </div>
            <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-3">
              <p className="text-xs text-slate-400">Do powtórki / Wyjaśnienia</p>
              <p className="mt-0.5 text-lg font-bold text-slate-100">
                <span className="text-rose-400">{stats.reviewCount}</span>
                {" / "}
                <span className="text-amber-400">{stats.explanationCount}</span>
              </p>
              <p className="text-[11px] text-slate-400">
                Podst. {stats.basicAnswered}/{stats.basicTotal} · Spec.{" "}
                {stats.specialistAnswered}/{stats.specialistTotal}
              </p>
            </div>
          </div>

          {examHistoryCount > 0 && (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-900/60 px-3 py-2 text-xs text-slate-300">
              <span>Ukończone egzaminy próbne</span>
              <span className="font-semibold text-slate-100">
                {examHistoryCount} (zdane: {examPassedCount})
              </span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-900/50 px-3 py-2 text-xs text-slate-300">
            <span className="inline-flex items-center gap-1.5">
              <HardDrive className="h-4 w-4 text-emerald-400" />
              <span>
                Pamięć lokalna IndexedDB{storagePersisted ? " (trwała)" : ""}
              </span>
            </span>
            {recentProgress?.answeredAt && (
              <span className="text-slate-400">
                Ostatnia odp.: #{recentProgress.questionId} ·{" "}
                {formatTimestampPl(recentProgress.answeredAt)}
              </span>
            )}
          </div>

          <div className="space-y-2.5 rounded-2xl border border-slate-800 bg-slate-900/50 p-3.5">
            <h3 className="text-xs font-semibold tracking-wide text-slate-300 uppercase">
              Przenoszenie między telefonem a komputerem
            </h3>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => {
                  onExport();
                  setStatusMessage("Wyeksportowano plik JSON z postępem i historią egzaminów.");
                  setErrorMessage(null);
                }}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-amber-500 px-3 py-2 text-xs font-semibold text-slate-950 transition active:scale-95 hover:bg-amber-400"
              >
                <Download className="h-4 w-4" />
                <span>Eksportuj postęp (JSON)</span>
              </button>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-100 transition active:scale-95 hover:bg-slate-700"
              >
                <Upload className="h-4 w-4" />
                <span>Importuj z pliku JSON</span>
              </button>

              <input
                ref={fileInputRef}
                type="file"
                accept="application/json,.json"
                onChange={handleFileChange}
                className="hidden"
              />
            </div>

            {pendingImport && (
              <div className="space-y-2.5 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs">
                <p className="font-medium text-amber-100">
                  Gotowy plik do importu: {pendingImport.progress.length} pytań
                  {pendingImport.examHistory?.length
                    ? `, ${pendingImport.examHistory.length} egzaminów`
                    : ""}{" "}
                  (eksport: {formatTimestampPl(pendingImport.exportedAt)}).
                </p>

                <div className="flex gap-2">
                  <label className="flex flex-1 cursor-pointer items-center gap-2 rounded-lg border border-slate-700 bg-slate-900/90 px-2.5 py-2">
                    <input
                      type="radio"
                      name="importMode"
                      checked={importMode === "merge"}
                      onChange={() => setImportMode("merge")}
                    />
                    <span>Scal z obecnym</span>
                  </label>
                  <label className="flex flex-1 cursor-pointer items-center gap-2 rounded-lg border border-slate-700 bg-slate-900/90 px-2.5 py-2">
                    <input
                      type="radio"
                      name="importMode"
                      checked={importMode === "replace"}
                      onChange={() => setImportMode("replace")}
                    />
                    <span>Zastąp wszystko</span>
                  </label>
                </div>

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={handleApplyImport}
                    className="min-h-[38px] flex-1 rounded-lg bg-amber-500 px-3 font-semibold text-slate-950"
                  >
                    Potwierdź import
                  </button>
                  <button
                    type="button"
                    onClick={() => setPendingImport(null)}
                    className="min-h-[38px] rounded-lg bg-slate-800 px-3 text-slate-300"
                  >
                    Anuluj
                  </button>
                </div>
              </div>
            )}

            {statusMessage && (
              <p className="rounded-lg bg-emerald-950/60 px-3 py-2 text-xs text-emerald-200 ring-1 ring-emerald-500/30">
                {statusMessage}
              </p>
            )}
            {errorMessage && (
              <p className="rounded-lg bg-rose-950/60 px-3 py-2 text-xs text-rose-200 ring-1 ring-rose-500/30">
                {errorMessage}
              </p>
            )}
          </div>

          <div className="border-t border-slate-800 pt-3">
            {!confirmReset ? (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="inline-flex min-h-[40px] items-center gap-1.5 text-xs text-rose-400 hover:text-rose-300"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Wyczyść cały postęp na tym urządzeniu</span>
              </button>
            ) : (
              <div className="flex items-center justify-between gap-2 rounded-xl border border-rose-500/40 bg-rose-950/40 p-3 text-xs">
                <span className="text-rose-200">Usunąć cały postęp z IndexedDB?</span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      await onResetAll();
                      setConfirmReset(false);
                      setStatusMessage("Wyczyszczono zapisany postęp.");
                    }}
                    className="rounded-lg bg-rose-600 px-3 py-1.5 font-semibold text-white"
                  >
                    Usuń
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmReset(false)}
                    className="rounded-lg bg-slate-800 px-3 py-1.5 text-slate-200"
                  >
                    Nie
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="flex items-center justify-between border-t border-slate-800 pt-3 text-[11px] text-slate-500">
            <span>
              MotoTeoria · By <strong className="font-semibold text-slate-400">Softica</strong>
            </span>
            <a
              href="/polityka-prywatnosci"
              target="_blank"
              rel="noopener noreferrer"
              className="text-slate-400 underline decoration-slate-700 underline-offset-2 hover:text-slate-200"
            >
              Polityka prywatności
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
