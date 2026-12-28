import { Component, type ErrorInfo, type ReactNode } from "react";
import { clearStoredSession } from "../client";

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

export class ErrorBoundary extends Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error("Unhandled UI error", error, info.componentStack);
  }

  private handleReload = (): void => {
    window.location.reload();
  };

  private handleResetSession = (): void => {
    clearStoredSession();
    window.location.reload();
  };

  override render(): ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="app-shell">
        <main className="lobby-wrap">
          <div className="ivory-card" style={{ textAlign: "center" }}>
            <h2 className="card-title">Something went wrong</h2>
            <p className="card-meta" style={{ margin: 0 }}>
              The table could not render. Reload the page, or reset your saved
              room to start fresh.
            </p>
            <button
              type="button"
              className="btn-primary"
              onClick={this.handleReload}
            >
              Reload
            </button>
            <button
              type="button"
              className="btn-secondary"
              onClick={this.handleResetSession}
              style={{
                color: "var(--ink-primary)",
                borderColor: "rgba(22,30,26,0.2)",
              }}
            >
              Reset Saved Room
            </button>
          </div>
        </main>
      </div>
    );
  }
}
