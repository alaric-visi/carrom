import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/jetbrains-mono';
import './index.css';
import { App } from './app/App';
import { installErrorReports, reportError } from './app/errorReports';

installErrorReports();

const rootElement = document.getElementById('root');
if (!rootElement) throw new Error('Missing #root element in index.html');

// React's own errors: those a boundary caught (the board failing, say), and those none did.
const reactError = (error: unknown) => {
  console.error(error);
  reportError('react', error);
};

createRoot(rootElement, { onCaughtError: reactError, onUncaughtError: reactError }).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
