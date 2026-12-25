import { type ComponentProps, useEffect, useId, useState } from 'react';

import { useOnline } from '../../lib/use-online';
import { Button } from '../ui/button';
import { Spinner } from '../ui/spinner';

/** True once `active` has stayed true for `delay` ms, so a quick save does not flash a spinner. */
function useDelayed(active: boolean, delay: number) {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (!active) return;
    const timer = window.setTimeout(() => setShown(true), delay);
    return () => {
      window.clearTimeout(timer);
      setShown(false);
    };
  }, [active, delay]);
  return active && shown;
}

/**
 * The submit button of a form (#292). While the server answers it is disabled and shows a spinner after a short delay;
 * while the browser is offline it keeps focus, ignores clicks and says why.
 */
export function SaveButton({
  pending,
  children = 'Save',
  ...props
}: Omit<ComponentProps<typeof Button>, 'type' | 'disabled'> & { pending: boolean }) {
  const online = useOnline();
  const reasonId = useId();
  const spinner = useDelayed(pending, 300);
  return (
    <>
      <Button
        {...props}
        type="submit"
        disabled={pending}
        aria-busy={pending || undefined}
        aria-disabled={!online || undefined}
        aria-describedby={online ? undefined : reasonId}
        onClick={(event) => {
          if (!online) event.preventDefault();
          else props.onClick?.(event);
        }}
      >
        {spinner ? <Spinner size="sm" label="Saving" /> : null}
        {/* The label needs its own element: page translation replaces bare text, and React then cannot insert the spinner before it (#383). */}
        <span>{children}</span>
      </Button>
      {online ? null : (
        <span id={reasonId} className="text-caption text-muted-foreground">
          You are offline. Saving is paused.
        </span>
      )}
    </>
  );
}
