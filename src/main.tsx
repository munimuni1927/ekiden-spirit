import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import { ErrorBoundary } from './app/components/ErrorBoundary';
import './app/styles/tokens.css';
import './app/styles.css';
import './app/styles/success.css';
import './app/styles/manager.css';

// 起動できたことを index.html の見張りに知らせる
(window as unknown as { __ekidenBooted?: boolean }).__ekidenBooted = true;

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
);
