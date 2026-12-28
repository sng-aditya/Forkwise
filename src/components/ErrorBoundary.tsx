import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface State {
  hasError: boolean;
  message: string;
}

function prefersLightMode(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-color-scheme: light)').matches;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || 'An unexpected rendering error occurred.',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('Grandmaster Chess ErrorBoundary caught:', error, info);
  }

  handleReload = () => {
    this.setState({ hasError: false, message: '' });
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      const isLight = prefersLightMode();
      return (
        <div
          className={`min-h-[100dvh] flex items-center justify-center p-6 ${
            isLight
              ? 'bg-[#f3f4f1] text-[#202621]'
              : 'bg-[#151719] text-[#f0f1ee]'
          }`}
        >
          <div
            className={`max-w-md w-full border rounded-2xl p-6 shadow-2xl text-center flex flex-col items-center gap-3 ${
              isLight
                ? 'bg-white border-red-700/30'
                : 'bg-[#202325] border-red-400/30'
            }`}
          >
            <AlertTriangle
              className={`w-10 h-10 ${isLight ? 'text-[#b91c1c]' : 'text-[#fca5a5]'}`}
              aria-hidden="true"
            />
            <h1 className="text-lg font-bold">Something went wrong</h1>
            <p className={`text-sm break-words ${isLight ? 'text-[#505a53]' : 'text-[#b1b7b4]'}`}>
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={this.handleReload}
              className={`mt-2 px-4 py-2.5 min-h-[44px] rounded-xl text-sm font-semibold flex items-center gap-1.5 cursor-pointer ${
                isLight
                  ? 'bg-[#405f38] hover:bg-[#34502e] text-white'
                  : 'bg-[#a9c99a] hover:bg-[#bfd9b2] text-[#192219]'
              }`}
            >
              <RotateCcw className="w-4 h-4" aria-hidden="true" />
              Reload Application
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
