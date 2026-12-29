import { useContext, useEffect, useRef } from 'react';
import { UNSAFE_NavigationContext } from 'react-router';

import { setBackGuard } from './back-guard';
import { useUnsavedChanges } from './components/unsaved-changes/use-unsaved-changes';

/** Navigation state of a page change that follows a save: nothing typed is lost, so it is not asked about. */
export const savedState = { saved: true };

const historyIndex = () => (window.history.state as { idx?: number } | null)?.idx;

/**
 * #412 The kit's leave guard plus this app's router: while `dirty`, links, `navigate()` and the browser's Back and
 * Forward ask first too. React Router's own `useBlocker` works only with its data router, which this app does not use
 * and whose size does not fit the JavaScript budget, so the navigator is wrapped instead.
 */
export function useLeaveGuard(dirty: boolean) {
  const { guard, dialogProps } = useUnsavedChanges({ dirty });
  const { navigator } = useContext(UNSAFE_NavigationContext);
  // Set when the person chose Discard, so the Back they asked for is let through.
  const leaving = useRef(false);

  useEffect(() => {
    if (!dirty) return;
    leaving.current = false;
    const { push, replace } = navigator;
    const ask =
      (go: typeof push): typeof push =>
      (to, state, options) => {
        if (state === savedState) go(to, state, options);
        else guard(() => go(to, state, options));
      };
    Object.assign(navigator, { push: ask(push), replace: ask(replace) });

    const here = historyIndex();
    let undoing = false;
    // The browser has already moved when it reports Back, so the page is put back before the question. The router,
    // which listens after this, never sees the move.
    setBackGuard((event) => {
      if (leaving.current) return;
      if (undoing) {
        undoing = false;
        event.stopImmediatePropagation();
        return;
      }
      const there = historyIndex();
      if (here === undefined || there === undefined || there === here) return;
      event.stopImmediatePropagation();
      undoing = true;
      window.history.go(here - there);
      guard(() => {
        leaving.current = true;
        window.history.go(there - here);
      });
    });
    return () => {
      Object.assign(navigator, { push, replace });
      setBackGuard(undefined);
    };
  }, [dirty, guard, navigator]);

  return { guard, dialogProps };
}
