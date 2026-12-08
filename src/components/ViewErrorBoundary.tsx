import React from 'react';
import { AlertCircle, RotateCcw, Home } from 'lucide-react';

interface ViewErrorBoundaryProps {
  viewName: string;
  onReturnHome?: () => void;
  children: React.ReactNode;
}

interface ViewErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
  retryNonce: number;
}

export class ViewErrorBoundary extends React.Component<
  ViewErrorBoundaryProps,
  ViewErrorBoundaryState
> {
  constructor(props: ViewErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      errorMessage: '',
      retryNonce: 0,
    };
  }

  static getDerivedStateFromError(error: unknown): Partial<ViewErrorBoundaryState> {
    const message =
      error instanceof Error
        ? error.message
        : typeof error === 'string'
        ? error
        : 'Bilinmeyen bileşen çalışma zamanı hatası.';

    return {
      hasError: true,
      errorMessage: message,
    };
  }

  componentDidCatch(error: unknown, errorInfo: React.ErrorInfo): void {
    console.error(
      `[ATELIER ViewErrorBoundary - ${this.props.viewName}]`,
      error,
      errorInfo
    );
  }

  handleRetry = (): void => {
    this.setState((prev) => ({
      hasError: false,
      errorMessage: '',
      retryNonce: prev.retryNonce + 1,
    }));
  };

  handleGoHome = (): void => {
    this.setState((prev) => ({
      hasError: false,
      errorMessage: '',
      retryNonce: prev.retryNonce + 1,
    }));
    this.props.onReturnHome?.();
  };

  render(): React.ReactNode {
    if (this.state.hasError) {
      return (
        <section className="bg-[#0D0D0D] text-[#EDEDED] py-8">
          <div className="border border-[#EDEDED] bg-[#151515] p-6 space-y-5">
            <div className="flex items-start gap-3">
              <AlertCircle
                size={18}
                strokeWidth={1.25}
                className="text-[#EDEDED] shrink-0 mt-0.5"
              />
              <div className="space-y-1.5 min-w-0">
                <span className="block tech-label text-[#737373]">
                  SEKME HATA KORUMASI · {this.props.viewName}
                </span>
                <h2 className="font-display text-lg tracking-tight text-[#EDEDED]">
                  Bu görünüm yüklenirken beklenmeyen bir hata oluştu
                </h2>
                <p className="text-xs text-[#EDEDED] leading-relaxed break-words border-l border-[#262626] pl-3 py-1 bg-[#0D0D0D]">
                  {this.state.errorMessage || 'Hata detayı alınamadı.'}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-[#262626]">
              <button
                type="button"
                onClick={this.handleRetry}
                className="bg-[#EDEDED] text-[#0D0D0D] py-3 px-4 tech-label font-medium flex items-center justify-center gap-2 rounded-none"
              >
                <RotateCcw size={14} strokeWidth={1.25} />
                <span>TEKRAR DENE</span>
              </button>

              {this.props.onReturnHome && (
                <button
                  type="button"
                  onClick={this.handleGoHome}
                  className="border border-[#262626] bg-[#0D0D0D] hover:border-[#EDEDED] text-[#EDEDED] py-3 px-4 tech-label flex items-center justify-center gap-2 rounded-none transition-colors"
                >
                  <Home size={14} strokeWidth={1.25} />
                  <span>ANA EKRANA DÖN (BUGÜN)</span>
                </button>
              )}
            </div>
          </div>
        </section>
      );
    }

    return (
      <React.Fragment key={this.state.retryNonce}>
        {this.props.children}
      </React.Fragment>
    );
  }
}
