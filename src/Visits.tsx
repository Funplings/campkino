import { Analytics, type BeforeSend } from '@vercel/analytics/react';
import { useLocation } from 'react-router-dom';

/**
 * Vercel Web Analytics gets the kind of page only, such as /film/:id.
 * It never gets ids, search words or invite codes. It uses no cookies.
 */
const kind = (path: string) => (path || '/').replace(/\/[0-9a-f-]{8,}(?=\/|$)/gi, '/:id').replace(/\/\d+(?=\/|$)/g, '/:id');
const hidePage: BeforeSend = (event) => ({ ...event, url: location.origin + kind(location.hash.slice(1).split('?')[0]) });

/** Counts visits. The site uses a # in its addresses, so it tells Vercel when the page changes. */
export function Visits() {
  const page = kind(useLocation().pathname);
  return <Analytics route={page} path={page} beforeSend={hidePage} />;
}
