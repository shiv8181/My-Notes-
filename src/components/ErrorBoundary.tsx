import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { FIREBASE_CONSOLE_DATA_URL } from '../lib/firebase';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
  isQuotaError: boolean;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    message: '',
    isQuotaError: false,
  };

  public static getDerivedStateFromError(error: Error): State {
    let display = error.message || 'Something unexpected happened.';
    let isQuota = false;

    try {
      const parsed = JSON.parse(error.message) as { error?: string };
      if (parsed?.error) {
        display = parsed.error;
      }
    } catch {
      // Plain error message
    }

    if (display.toLowerCase().includes('quota exceeded')) {
      isQuota = true;
    }

    return {
      hasError: true,
      message: display,
      isQuotaError: isQuota,
    };
  }

  public componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Uncaught application error:', error, info);
  }

  private handleReset = () => {
    this.setState({ hasError: false, message: '', isQuotaError: false });
    window.location.reload();
  };

  public render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="min-h-screen bg-[#F6F8FB] flex items-center justify-center p-6">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-6 shadow-sm">
          <div className="flex items-center gap-3 text-amber-700 mb-3">
            <AlertTriangle className="w-5 h-5 shrink-0" />
            <h1 className="text-lg font-semibold text-slate-900">
              {this.state.isQuotaError ? 'Daily Limit Reached' : 'Unable to Complete Action'}
            </h1>
          </div>
          <p className="text-sm text-slate-600 leading-relaxed mb-4">
            {this.state.isQuotaError
              ? 'Your daily database quota has been reached. It resets at midnight Pacific Time, or you can upgrade your project plan in the Firebase Console.'
              : this.state.message}
          </p>
          {this.state.isQuotaError && (
            <a
              href={FIREBASE_CONSOLE_DATA_URL}
              target="_blank"
              rel="noreferrer"
              className="block text-sm font-medium text-[#1D5FA7] underline underline-offset-2 mb-5"
            >
              Open Firebase Database Usage
            </a>
          )}
          <button
            onClick={this.handleReset}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#1A2538] text-white text-sm font-medium hover:bg-[#23324A] transition-colors"
          >
            <RotateCcw className="w-4 h-4" />
            Reload Workspace
          </button>
        </div>
      </div>
    );
  }
}
