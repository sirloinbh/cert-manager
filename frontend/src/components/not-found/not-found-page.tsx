import { Link } from 'react-router';

import { Button } from '../ui/button';
import { EmptyState } from '../ui/empty-state';

/** A page for something that does not exist (an unknown goal id, a deleted record), with the way back. */
export function NotFoundPage({
  title = 'Not found',
  message,
  backTo,
}: {
  title?: string;
  message: string;
  backTo: { to: string; label: string };
}) {
  return (
    <EmptyState
      className="break-keep"
      title={title}
      description={message}
      action={
        <Button asChild variant="outline">
          <Link to={backTo.to}>{backTo.label}</Link>
        </Button>
      }
    />
  );
}
