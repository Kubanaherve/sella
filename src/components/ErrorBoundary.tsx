import { Component, type ErrorInfo, type ReactNode } from "react";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { isChunkLoadError, reloadForNewVersion } from "@/lib/appErrors";
import { ui } from "@/lib/uiLang";

type Props = { children: ReactNode; label?: string };
type State = { error: Error | null; recoveryKey: number };

/**
 * Keeps one broken screen from blanking the whole app. The person sees a calm
 * message in their language and two ways out; the technical text stays folded
 * under "Details" for support.
 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null, recoveryKey: 0 };

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(`[ErrorBoundary${this.props.label ? `:${this.props.label}` : ""}]`, error, info);
    // A page file missing after an update: load the new version instead.
    if (isChunkLoadError(error)) reloadForNewVersion();
  }

  render() {
    const { error } = this.state;
    if (!error) {
      return <div key={this.state.recoveryKey}>{this.props.children}</div>;
    }

    return (
      <div role="alert" className="flex min-h-[60vh] flex-col items-center justify-center p-6 text-center">
        <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-500/10 text-amber-600">
          <RefreshCw size={24} aria-hidden />
        </span>
        <p className="mt-4 text-[17px] font-semibold">{ui("Iki gice nticyafungutse", "This screen didn't load")}</p>
        <p className="mt-1.5 max-w-xs text-[13.5px] text-muted-foreground">
          {ui(
            "Ibyo wari wabitse ntibyatakaye. Ongera ugerageze, cyangwa usubire Ahabanza.",
            "What you already saved is safe. Try again, or go back to Home."
          )}
        </p>
        <div className="mt-5 flex gap-2">
          <Button variant="outline" onClick={() => this.setState((s) => ({ error: null, recoveryKey: s.recoveryKey + 1 }))}>
            {ui("Ongera ugerageze", "Try again")}
          </Button>
          <Button onClick={() => window.location.assign("/dashboard")}>{ui("Ahabanza", "Home")}</Button>
        </div>
        <details className="mt-6 max-w-sm text-left text-[11px] text-muted-foreground">
          <summary className="cursor-pointer text-center">{ui("Ibisobanuro", "Details")}</summary>
          <p className="mt-2 break-words font-mono">
            {this.props.label ? `${this.props.label}: ` : ""}
            {error.message || "Unexpected error"}
          </p>
        </details>
      </div>
    );
  }
}
