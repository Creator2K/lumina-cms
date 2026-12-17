import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './studio.css';
import './appearance.css';
import { Appearance } from './components/Appearance';

// A tab that was open during a deployment may reference an old route chunk.
window.addEventListener('vite:preloadError', (event) => {
  const last = Number(sessionStorage.getItem('lumina-reloaded'));
  if (navigator.onLine && Date.now() - last > 60000) {
    event.preventDefault();
    sessionStorage.setItem('lumina-reloaded', String(Date.now()));
    location.reload();
  }
});

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <Appearance>
      <App />
    </Appearance>
  </React.StrictMode>,
);

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => undefined);
  });
}
