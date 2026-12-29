import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
// The styles of every part come with the page, also of those that are loaded later (later.tsx): styles.css and low.css have to be the last.
import './bossentrance.css';
import './tablescene.css';
import './intro.css';
import './howto.css';
import './setup.css';
import './later.css';
import { App } from './App.tsx';
import { restoreCovers } from './art/cover.ts';
import { restoreLook } from './art/theme.ts';
import { installScale } from './scale.ts';
import './styles.css';
import './low.css';

installScale();
// The chosen theme (and card back and cloth) first, so the page doesn't start in the old one and jump; but never wait long for it.
void Promise.race([Promise.all([restoreLook(), restoreCovers()]), new Promise((done) => setTimeout(done, 1500))]).then(() => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
});
