import { createRoot } from 'react-dom/client';
import { AdminApp } from './admin/AdminApp';
import './index.css';

if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
  const swBase = window.location.pathname.startsWith('/SPG777-') ? '/SPG777-/' : '/';
  navigator.serviceWorker
    .register(`${swBase}sw.js`, { scope: swBase, updateViaCache: 'none' })
    .catch(() => {});
}

createRoot(document.getElementById('admin-root')!).render(<AdminApp />);


