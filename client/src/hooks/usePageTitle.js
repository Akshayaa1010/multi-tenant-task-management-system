import { useEffect } from 'react';

export const APP_NAME = 'Tenantly';

/** Sets the browser tab title to "<page> · Tenantly". */
export function usePageTitle(page) {
  useEffect(() => {
    document.title = page ? `${page} · ${APP_NAME}` : APP_NAME;
  }, [page]);
}
