import React from 'react';
import ReactDOM from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App';
import { ViewErrorBoundary } from './components/ViewErrorBoundary';
import './index.css';

// PWA Otomatik Güncelleme: Uygulama açıldığında ve arka plandan öne geldiğinde
// kullanıcıya sormadan yeni sürümü kontrol edip önbelleği yeniler.
const updateSW = registerSW({
  immediate: true,
  onRegisteredSW(_swUrl, registration) {
    if (!registration) return;

    const checkForUpdate = () => {
      registration.update().catch(() => {
        // Çevrimdışı durumda sessiz geç
      });
    };

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        checkForUpdate();
      }
    });

    window.addEventListener('focus', checkForUpdate);
  },
  onNeedRefresh() {
    updateSW(true);
  },
});

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ViewErrorBoundary
      viewName="ATELIER UYGULAMA KABUĞU"
      onReturnHome={() => window.location.reload()}
    >
      <App />
    </ViewErrorBoundary>
  </React.StrictMode>
);
