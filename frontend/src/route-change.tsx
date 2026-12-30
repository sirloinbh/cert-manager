import { useEffect, useRef } from 'react';
import { matchPath, useLocation, useNavigationType } from 'react-router';

/**
 * #403 What a full page load does by itself and a client-side one does not: names the tab after the page, opens the page
 * at the top and moves focus to its content, so a screen reader hears that the page changed. Back and forward keep the
 * browser's own scroll position. Renders nothing; put it inside the shell, whose <main> takes the focus.
 */
export function RouteChange({
  titles,
  appName,
}: {
  /** Route path and page title; the first path that matches counts. */
  titles: readonly (readonly [path: string, title: string])[];
  appName: string;
}) {
  const { pathname } = useLocation();
  const type = useNavigationType();
  const shown = useRef(pathname);

  const title = titles.find(([path]) => matchPath(path, pathname))?.[1];
  useEffect(() => {
    document.title = title ? `${title} · ${appName}` : appName;
  }, [title, appName]);

  useEffect(() => {
    if (shown.current === pathname) return;
    shown.current = pathname;
    if (type === 'POP') return;
    window.scrollTo(0, 0);
    // The More menu and the search dialog hand focus back to their button when they are gone, at once or after they
    // faded out, so the page takes the focus after that.
    const leaving = document.querySelector('[role="dialog"][data-state="closed"]');
    const focus = () => {
      if (leaving?.isConnected) timer = window.setTimeout(focus, 50);
      // A dialog that the new page opened keeps its focus.
      else if (!document.activeElement?.closest('[role="dialog"]'))
        document.getElementById('main')?.focus({ preventScroll: true });
    };
    let timer = window.setTimeout(focus, 50);
    return () => window.clearTimeout(timer);
  }, [pathname, type]);
  return null;
}
