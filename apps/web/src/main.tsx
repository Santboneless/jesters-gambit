import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import { restoreLook } from './art/theme.ts';
import './styles.css';

// The chosen theme first, so the page doesn't start in the old one and jump; but never wait long for it.
void Promise.race([restoreLook(), new Promise((done) => setTimeout(done, 1500))]).then(() => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
});
