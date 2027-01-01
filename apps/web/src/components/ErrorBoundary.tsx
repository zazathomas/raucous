import { AlertTriangle, Home, RotateCcw } from "lucide-react";
import { Component } from "react";
import type { ErrorInfo, JSX, ReactNode } from "react";

export interface ErrorBoundaryProps {
  children: ReactNode;
  title?: string;
  description?: string;
  resetKey?: string | number | null;
  onReset?: () => void;
  fallbackActionLabel?: string;
  darkSurface?: boolean;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string | null;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  override state: ErrorBoundaryState = {
    hasError: false,
    errorMessage: null,
  };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || "Unexpected display error.",
    };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    // Log to console so debugging remains easy without crashing the whole shell.
    console.error("[Raucous ErrorBoundary]", error, info.componentStack);
  }

  override componentDidUpdate(prevProps: ErrorBoundaryProps): void {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false, errorMessage: null });
    }
  }

  private handleReset = (): void => {
    this.setState({ hasError: false, errorMessage: null });
    if (this.props.onReset) {
      this.props.onReset();
    } else if (typeof window !== "undefined") {
      window.location.reload();
    }
  };

  override render(): JSX.Element | ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const dark = Boolean(this.props.darkSurface);
    const title = this.props.title ?? "Something tripped at the table";
    const description =
      this.props.description ??
      "A screen ran into an unexpected snag. Your room and scores are still safe on the server.";

    return (
      <div
        role="alert"
        className={
          dark
            ? "flex min-h-[280px] flex-col items-center justify-center rounded-3xl border border-felt-line bg-felt-card p-6 text-center text-[#FAF6EF]"
            : "flex min-h-[280px] flex-col items-center justify-center rounded-3xl border border-line bg-card p-6 text-center text-ink shadow-lg"
        }
      >
        <div
          className={
            dark
              ? "mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-terracotta/20 text-terracotta"
              : "mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-terracotta-soft text-terracotta"
          }
        >
          <AlertTriangle size={24} />
        </div>
        <h2 className="font-display text-xl font-bold">{title}</h2>
        <p
          className={
            dark
              ? "mt-1.5 max-w-md text-sm text-[#B8AFA4]"
              : "mt-1.5 max-w-md text-sm text-stone"
          }
        >
          {description}
        </p>
        {this.state.errorMessage ? (
          <p
            className={
              dark
                ? "mt-2 max-w-md truncate rounded-xl bg-white/5 px-3 py-1 font-mono text-xs text-[#A39A8F]"
                : "mt-2 max-w-md truncate rounded-xl bg-card-alt px-3 py-1 font-mono text-xs text-stone"
            }
          >
            {this.state.errorMessage}
          </p>
        ) : null}
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
          <button
            type="button"
            onClick={this.handleReset}
            className="btn-tactile inline-flex min-h-[44px] items-center gap-2 rounded-2xl bg-terracotta px-5 py-2.5 text-sm font-bold text-white shadow-sm"
          >
            <RotateCcw size={16} />
            {this.props.fallbackActionLabel ?? "Reload Screen"}
          </button>
          <a
            href="/"
            className={
              dark
                ? "btn-tactile inline-flex min-h-[44px] items-center gap-2 rounded-2xl border border-felt-line bg-white/5 px-4 py-2.5 text-sm font-bold text-[#FAF6EF]"
                : "btn-tactile inline-flex min-h-[44px] items-center gap-2 rounded-2xl border border-line-strong bg-card-alt px-4 py-2.5 text-sm font-bold text-ink"
            }
          >
            <Home size={16} />
            Home
          </a>
        </div>
      </div>
    );
  }
}
