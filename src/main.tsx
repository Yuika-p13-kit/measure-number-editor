import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { configurePdfjsAssets, configurePdfjsWorker } from './pdf/pdfDocument.ts';

configurePdfjsWorker();
configurePdfjsAssets(new URL('pdfjs/', document.baseURI).href);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
