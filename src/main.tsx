import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { initSpgCloudSync } from './lib/spgCloudSync.ts';
import './index.css';

const isNestedSpgGameFrame = (() => {
  try {
    return (
      typeof window !== 'undefined' &&
      window.self !== window.top &&
      Boolean(
        (window.parent as unknown as { SPG_OPEN_GAME?: unknown; __SPG_ACTIVE_GAME?: unknown })
          ?.SPG_OPEN_GAME ||
          (window.parent as unknown as { __SPG_ACTIVE_GAME?: unknown })?.__SPG_ACTIVE_GAME
      )
    );
  } catch {
    return false;
  }
})();

const isCapacitorNative =
  typeof window !== 'undefined' &&
  Boolean(
    (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } })
      .Capacitor?.isNativePlatform?.()
  );

if (typeof window !== 'undefined' && 'caches' in window) {
  window.caches
    .keys()
    .then((keys) => Promise.all(keys.map((k) => window.caches.delete(k))))
    .catch(() => {});
}

if (typeof window !== 'undefined' && 'serviceWorker' in navigator && !isCapacitorNative) {
  const swBase = window.location.pathname.startsWith('/SPG777-') ? '/SPG777-/' : '/';
  navigator.serviceWorker
    .getRegistrations()
    .then(async (regs) => {
      for (const reg of regs) {
        const scriptUrl = reg.active?.scriptURL || reg.waiting?.scriptURL || reg.installing?.scriptURL || '';
        if (!scriptUrl.includes('sw.js?v=9')) {
          await reg.unregister().catch(() => {});
        }
      }
      return navigator.serviceWorker.register(`${swBase}sw.js?v=9`, {
        scope: swBase,
        updateViaCache: 'none',
      });
    })
    .then((reg) => {
      reg.update().catch(() => {});
    })
    .catch(() => {});
}

if (!isNestedSpgGameFrame) {
  initSpgCloudSync();
  createRoot(document.getElementById('root')!).render(
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  );
}
