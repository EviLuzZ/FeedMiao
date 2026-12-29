import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { installGlobalErrorListeners } from './lib/errorLogger.ts';
import { configureNativeViewport } from './lib/nativeViewport';
import './index.css';

configureNativeViewport(window as unknown as Parameters<typeof configureNativeViewport>[0], document);
installGlobalErrorListeners();

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>
);
