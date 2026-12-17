import React from 'react';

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

  componentDidCatch(error: Error) {
    console.error('Application ErrorBoundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-[#F8F9FA] dark:bg-[#0D0F12] px-6">
          <div className="max-w-md w-full rounded-2xl bg-white dark:bg-[#16191F] border border-zinc-200 dark:border-zinc-800 p-8 text-center">
            <h1 className="font-editorial text-2xl font-semibold text-zinc-900 dark:text-zinc-100">
              Qualcosa è andato storto
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
              Riprova a ricaricare la pagina o verifica la connessione.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-6 inline-flex items-center justify-center rounded-xl bg-zinc-900 dark:bg-zinc-100 px-5 py-2.5 text-sm font-medium text-white dark:text-zinc-900 hover:opacity-90 transition-opacity"
            >
              Ricarica Sfoglia
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
