import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from '@/App';
import { AutoUpdateGate } from '@/components/AutoUpdateGate';
import { ThemeProvider } from '@/contexts/ThemeContext';
import '@/index.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeProvider>
      <AutoUpdateGate />
      <App />
    </ThemeProvider>
  </StrictMode>
);
