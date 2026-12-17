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
        <div className="min-h-screen flex items-center justify-center bg-[#FFFDF8] dark:bg-[#14131B] px-6">
          <div className="max-w-md w-full rounded-2xl bg-white dark:bg-[#1D1B26] border border-[#DBD0FA] dark:border-[#DBD0FA]/25 p-8 text-center">
            <h1 className="font-editorial text-2xl font-semibold text-[#1F1D2B] dark:text-[#F5F3FA]">
              Qualcosa è andato storto
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-[#59536B] dark:text-[#B9B3CB]">
              Riprova a ricaricare la pagina o verifica la connessione.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-6 inline-flex items-center justify-center rounded-xl bg-[#DBD0FA] hover:bg-[#CEC0F8] border border-[#C5B4F4] px-5 py-2.5 text-sm font-semibold text-[#1F1D2B] transition-colors"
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
