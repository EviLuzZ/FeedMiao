import React from 'react';
import { logAppError } from '../lib/errorLogger';

interface ErrorBoundaryState {
  hasError: boolean;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('Application ErrorBoundary caught:', error);
    logAppError({
      source: 'ui',
      message: error.message || 'Errore imprevisto nell’interfaccia',
      details: info.componentStack?.trim().split('\n')[0]?.trim(),
    });
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-pal-mist dark:bg-pal-dark-bg px-6">
          <div className="max-w-md w-full rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac dark:border-pal-amethyst/30 p-8 text-center">
            <h1 className="font-editorial text-2xl font-semibold text-pal-deep dark:text-pal-mist">
              Qualcosa è andato storto
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-pal-muted dark:text-pal-lilac">
              Riprova a ricaricare la pagina o verifica la connessione.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-6 inline-flex items-center justify-center rounded-xl bg-pal-royal hover:bg-pal-deep dark:bg-pal-amethyst dark:hover:bg-pal-lilac px-5 py-2.5 text-sm font-semibold text-white dark:text-pal-dark-bg transition-colors"
            >
              Ricarica FeedMiao
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
