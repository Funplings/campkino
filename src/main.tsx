import '@tangible/ui/styles';
import '@tangible/ui/styles/app';
import '@fontsource-variable/sora/index.css';
import '@fontsource-variable/nunito/index.css';
import '@fontsource-variable/nunito/wght-italic.css';
import './styles.css';
import { ToastProvider } from '@tangible/ui';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { createHashRouter, RouterProvider } from 'react-router-dom';
import { App } from './App';
import { applyColors } from './colors';
import { Gate } from './Gate';
import { Visits } from './Visits';

// Written out, so that the build leaves the sample data out of the real site.
const Site = import.meta.env.MODE === 'demo' ? lazy(() => import('./Demo').then((m) => ({ default: m.Demo }))) : Gate;

applyColors();

const cache = new QueryClient({ defaultOptions: { queries: { staleTime: 60_000, retry: 2 } } });

const router = createHashRouter([{
  path: '*',
  element: (
    <>
      <Suspense><Site><App /></Site></Suspense>
      {import.meta.env.LOCAL_DB && <div className="local-db-label">Local test data</div>}
      {import.meta.env.PROD && !import.meta.env.LOCAL_DB && import.meta.env.MODE !== 'demo' && <Visits />}
    </>
  ),
}]);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={cache}>
      <ToastProvider placement="bottom" duration={6000}>
        <RouterProvider router={router} />
      </ToastProvider>
    </QueryClientProvider>
  </StrictMode>,
);
