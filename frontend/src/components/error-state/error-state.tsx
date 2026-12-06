import { errorText } from '../../lib/use-notice';
import { LoadFailed } from '../load-state/load-state';

/** A failed load on a list or detail page: the server's reason (or `fallback`) and a Try again button. */
export function ErrorState({
  error,
  fallback,
  onRetry,
  className,
}: {
  error: unknown;
  /** What could not be loaded, for example "Could not load the goals". */
  fallback: string;
  onRetry?: () => void;
  className?: string;
}) {
  return (
    <LoadFailed
      message={errorText(error, fallback)}
      {...(onRetry ? { onRetry } : {})}
      {...(className === undefined ? {} : { className })}
    />
  );
}
