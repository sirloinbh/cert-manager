/**
 * #412 Lets one form look at Back and Forward before the router does. The browser calls the `popstate` listeners of the
 * window in the order they were added (Chrome ignores `capture` there), so this one is added when the app loads:
 * app.tsx imports this file, and the router adds its own when it mounts.
 */
let guard: ((event: PopStateEvent) => void) | undefined;

window.addEventListener('popstate', (event) => guard?.(event));

export const setBackGuard = (next: typeof guard) => {
  guard = next;
};
