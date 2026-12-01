import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { initSpgCloudSync } from './lib/spgCloudSync.ts';
import './index.css';

initSpgCloudSync();

const isCapacitorNative =
  typeof window !== 'undefined' &&
  Boolean(
    (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } })
      .Capacitor?.isNativePlatform?.()
  );

if (typeof window !== 'undefined' && 'serviceWorker' in navigator && !isCapacitorNative) {
  registerSW({
    immediate: true,
    onRegisteredSW() {
      // Service worker active for HTTPS PWA caching
    },
    onRegisterError() {
      // Ignore transient SW registration failures in non-HTTPS contexts
    },
  });
}

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>
);
