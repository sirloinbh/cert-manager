import '@testing-library/jest-dom/vitest';

import { cleanup } from '@testing-library/react';
import { afterEach, vi } from 'vitest';

// A failed load shows its error at once. The retry-once rule is covered by lib/query.test.tsx.
vi.mock('../lib/query', async (importOriginal) => {
  const original = await importOriginal<typeof import('../lib/query')>();
  return {
    ...original,
    createQueryClient: (config: Parameters<typeof original.createQueryClient>[0] = {}) =>
      original.createQueryClient({
        ...config,
        defaultOptions: { ...config.defaultOptions, queries: { retry: false } },
      }),
  };
});

// jsdom has no matchMedia; the toaster and drawer read it to follow the system theme.
window.matchMedia ??= (query: string) =>
  ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  }) as MediaQueryList;

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  localStorage.clear();
  document.documentElement.className = '';
  // Pages are URLs; each test starts on the overview.
  window.history.replaceState(null, '', '/');
});
