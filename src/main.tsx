/// <reference types="vite/client" />
import React from 'react';
import ReactDOM from 'react-dom/client';
import './index.css';
import { App } from './App';

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(() => {
    // Service worker registration may be blocked in private/restricted browsers
  });
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
