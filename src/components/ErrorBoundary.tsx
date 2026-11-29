import { Component, type ErrorInfo, type ReactNode } from "react";

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo) {
    // Intentionally avoid exposing internal stack traces to the user UI
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-dvh items-center justify-center bg-slate-950 p-6 text-center text-slate-200">
          <div className="max-w-sm space-y-3 rounded-2xl border border-rose-500/30 bg-rose-950/30 p-5">
            <h1 className="text-base font-semibold text-rose-200">
              Wystąpił nieoczekiwany błąd aplikacji
            </h1>
            <p className="text-xs text-slate-300">
              Odśwież stronę, aby wznowić naukę. Twój zapisany postęp pozostaje bezpieczny w
              pamięci przeglądarki.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="rounded-xl bg-amber-500 px-4 py-2 text-xs font-semibold text-slate-950"
            >
              Odśwież stronę
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
