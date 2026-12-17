import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClientProvider } from '@tanstack/react-query';
import App from '@/App';
import { AutoUpdateGate } from '@/components/AutoUpdateGate';
import { ThemeProvider } from '@/contexts/ThemeContext';
import { queryClient } from '@/lib/queryClient';
import { initNativeUi } from '@/lib/native';
import '@/index.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <AutoUpdateGate />
        <App />
      </ThemeProvider>
    </QueryClientProvider>
  </StrictMode>
);

void initNativeUi();
