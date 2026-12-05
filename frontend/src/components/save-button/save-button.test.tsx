import { act, render, screen } from '@testing-library/react';
import { expect, test, vi } from 'vitest';

import { SaveButton } from './save-button';

test('the spinner appears only after a short wait, and the button is disabled at once', () => {
  vi.useFakeTimers();
  render(<SaveButton pending>Save</SaveButton>);
  const button = screen.getByRole('button', { name: 'Save' });
  expect(button).toBeDisabled();
  expect(screen.queryByRole('status', { name: 'Saving' })).toBeNull();
  act(() => {
    vi.advanceTimersByTime(300);
  });
  expect(screen.getByRole('status', { name: 'Saving' })).toBeInTheDocument();
});

test('an idle button shows no spinner', () => {
  render(<SaveButton pending={false}>Save</SaveButton>);
  expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled();
  expect(screen.queryByRole('status')).toBeNull();
});
