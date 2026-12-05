import { Bell } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { deadlineCountdown } from './certification-data';
import { Badge } from './components/ui/badge';
import { Button } from './components/ui/button';
import { Notice } from './components/ui/notice';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from './components/ui/sheet';
import { SkeletonList } from './components/ui/skeleton';
import { toast } from './components/ui/sonner';
import { formatDate } from './lib/format';
import { plural } from './lib/format';
import { ConfirmIcon, ExternalLinkIcon } from './lib/icons';
import { errorText } from './lib/use-notice';
import { cn } from './lib/utils';
import { queryKeys } from './query-keys';
import { useEditableData, useWrite } from './use-data';
import { alertCount, type UserAction, userActionApi } from './user-action-data';

// Alerts for things the user must do outside the app (#60): the bell in the top bar and its panel.

type ActionList = Awaited<ReturnType<typeof userActionApi.list>>;

const loadActions = () => userActionApi.list();

function ActionItem({
  action,
  pending,
  busy,
  onComplete,
}: {
  action: UserAction;
  /** Some completion is running, so every row ignores clicks. */
  pending: boolean;
  /** This row's own completion is running: only this row is announced as busy. */
  busy: boolean;
  onComplete: () => void;
}) {
  const overdue = action.daysUntilDue !== null && action.daysUntilDue < 0;
  return (
    <li className="flex flex-col gap-2 rounded-xl border bg-card p-3 text-card-foreground">
      <p className="text-body-sm font-medium wrap-anywhere break-keep">{action.title}</p>
      {action.note ? (
        <p className="text-caption wrap-anywhere break-keep whitespace-pre-wrap text-muted-foreground">
          {action.note}
        </p>
      ) : null}
      {action.dueDate !== null && action.daysUntilDue !== null ? (
        <p className={cn('text-caption', overdue && 'font-semibold text-destructive')}>
          <time dateTime={action.dueDate}>{formatDate(action.dueDate)}</time>
          {' · '}
          {deadlineCountdown(action.daysUntilDue)}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="outline"
          size="sm"
          // Not disabled: a disabled button would drop keyboard focus while the request runs.
          aria-disabled={pending || undefined}
          aria-busy={busy || undefined}
          className={pending ? 'pointer-events-none opacity-60' : undefined}
          aria-label={`Complete '${action.title}'`}
          onClick={pending ? undefined : onComplete}
        >
          <ConfirmIcon aria-hidden />
          Done
        </Button>
        {action.linkUrl ? (
          <Button asChild variant="link" size="sm">
            <a
              href={action.linkUrl}
              target="_blank"
              rel="noreferrer"
              aria-label={`Open the link for '${action.title}' (new tab)`}
            >
              Open link
              <ExternalLinkIcon aria-hidden />
            </a>
          </Button>
        ) : null}
      </div>
    </li>
  );
}

/** Goes in the top bar. The bell shows how many things are waiting; the panel lists them. */
export function UserActionAlerts() {
  const { loaded, data, reload } = useEditableData(queryKeys.userActions, loadActions);
  const [open, setOpen] = useState(false);
  const [pendingId, setPendingId] = useState<number>();
  const title = useRef<HTMLHeadingElement>(null);
  const actions = data?.actions ?? [];
  // The last failure stays until a read succeeds, so reloading does not make it look fine for a moment.
  const [lastError, setLastError] = useState<unknown>();
  if (loaded.state === 'error' && loaded.error !== lastError) setLastError(loaded.error);
  if (loaded.state === 'ok' && lastError !== undefined) setLastError(undefined);
  const hasError = lastError !== undefined;
  // Nothing to show because the list failed, which must not look like "nothing to do".
  const failed = hasError && !data;

  // The bell stays mounted across pages, so a tab left open would keep yesterday's alerts and counts.
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === 'visible') reload();
    };
    document.addEventListener('visibilitychange', refresh);
    return () => document.removeEventListener('visibilitychange', refresh);
  }, [reload]);

  // Once per visit, so that alerts are seen without opening the panel.
  const announced = useRef(false);
  const firstCount = loaded.state === 'ok' ? loaded.data.actions.length : 0;
  useEffect(() => {
    if (announced.current || firstCount === 0) return;
    announced.current = true;
    toast(`You have ${plural(firstCount, 'manual task')}`, {
      description: 'See them from the bell icon at the top.',
      // At the top it would cover the bell it points to.
      position: 'bottom-center',
    });
  }, [firstCount]);

  const completeAction = useWrite<unknown, UserAction, ActionList>(
    (action) => userActionApi.complete(action.id),
    {
      list: queryKeys.userActions,
      // The row stays, marked busy, until the server answers: another click must not complete a second one.
      applied: (list, _data, action) => ({
        ...list,
        actions: list.actions.filter((item) => item.id !== action.id),
      }),
    },
  );

  const complete = async (action: UserAction) => {
    setPendingId(action.id);
    try {
      // Gone once the server answered, even if refreshing the list then fails.
      await completeAction.mutateAsync(action);
      toast.success('Marked as done');
      // The button is gone with its row, so focus goes to the panel title.
      title.current?.focus();
    } catch (error) {
      toast.error(errorText(error, 'Could not mark as done'));
      // It may already be gone; the refreshed list then says what is true.
    } finally {
      setPendingId(undefined);
    }
  };

  const count = actions.length;
  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) reload();
      }}
    >
      <SheetTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="relative"
          aria-label={
            failed
              ? 'Could not load the manual task alerts'
              : count > 0
                ? plural(count, 'manual task alert')
                : 'Manual task alerts'
          }
        >
          <Bell aria-hidden />
          {failed || count > 0 ? (
            <Badge
              aria-hidden
              variant="destructive"
              className="absolute -top-1 -right-1 h-5 min-w-5 rounded-full px-1 leading-none font-semibold"
            >
              {failed ? '!' : alertCount(count)}
            </Badge>
          ) : null}
        </Button>
      </SheetTrigger>
      <SheetContent side="right" className="w-full sm:max-w-md">
        <SheetHeader className="border-b">
          <SheetTitle ref={title} tabIndex={-1} className="outline-none">
            Manual tasks
          </SheetTitle>
          <SheetDescription className="break-keep">
            These are things the app cannot do for you. Mark finished ones as done.
          </SheetDescription>
        </SheetHeader>
        {/* The list scrolls, not the panel, so the close button stays in reach. */}
        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 pb-4">
          {loaded.state === 'loading' && !data ? <SkeletonList rows={2} /> : null}
          {hasError ? (
            <Notice
              notice={{ kind: 'error', text: errorText(lastError, 'Could not load the alerts') }}
            />
          ) : null}
          {hasError ? (
            // Stays in place while retrying, so keyboard focus is not lost.
            <Button
              variant="outline"
              size="sm"
              aria-disabled={loaded.state === 'loading' || undefined}
              aria-busy={loaded.state === 'loading' || undefined}
              className={`w-fit ${loaded.state === 'loading' ? 'pointer-events-none opacity-60' : ''}`}
              onClick={loaded.state === 'loading' ? undefined : () => reload()}
            >
              Reload
            </Button>
          ) : null}
          {data && count === 0 && !hasError ? (
            <p className="text-body-sm break-keep text-muted-foreground">
              No manual tasks right now.
            </p>
          ) : null}
          {count > 0 ? (
            <ul className="flex flex-col gap-3">
              {actions.map((action) => (
                <ActionItem
                  key={action.id}
                  action={action}
                  pending={pendingId !== undefined}
                  busy={pendingId === action.id}
                  onComplete={() => void complete(action)}
                />
              ))}
            </ul>
          ) : null}
        </div>
      </SheetContent>
    </Sheet>
  );
}
