import { Bell } from 'lucide-react';
import { type MouseEvent, Suspense, useEffect, useRef, useState } from 'react';

import { deadlineCountdown } from './certification-data';
import { ConfirmDelete } from './components/confirm-delete/confirm-delete';
import { toastWithUndo } from './components/toasts/toasts';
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
import { RequestError } from './lib/api';
import { useCreateKey } from './lib/create-key';
import { formatDate, plural } from './lib/format';
import { AddIcon, ConfirmIcon, DeleteIcon, EditIcon, ExternalLinkIcon } from './lib/icons';
import { errorText } from './lib/use-notice';
import { cn } from './lib/utils';
import { UserActionDialog } from './pages';
import { queryKeys } from './query-keys';
import { useEditableData, useWrite } from './use-data';
import { useSectionFocus } from './use-section-focus';
import {
  alertCount,
  splitByReminder,
  type UserAction,
  userActionApi,
  type UserActionInput,
} from './user-action-data';

// Alerts for things the user must do outside the app (#60): the bell in the top bar and its panel.

type ActionList = Awaited<ReturnType<typeof userActionApi.list>>;

const loadActions = () => userActionApi.list();

const without = (list: ActionList, id: number): ActionList => ({
  ...list,
  actions: list.actions.filter((item) => item.id !== id),
});
/** Puts a saved row in its place; one that is not listed yet goes last until the refresh sorts the list. */
const withSaved = (list: ActionList, saved: UserAction): ActionList => ({
  ...list,
  actions: list.actions.some((item) => item.id === saved.id)
    ? list.actions.map((item) => (item.id === saved.id ? saved : item))
    : [...list.actions, saved],
});

function ActionItem({
  action,
  later,
  pending,
  busy,
  onComplete,
  onEdit,
  onRemove,
}: {
  action: UserAction;
  /** Its reminder day is still to come, so the row says when that is. */
  later: boolean;
  /** Some completion is running, so every row ignores clicks. */
  pending: boolean;
  /** This row's own completion is running: only this row is announced as busy. */
  busy: boolean;
  onComplete: () => void;
  onEdit: (event: MouseEvent<HTMLElement>) => void;
  onRemove: (event: MouseEvent<HTMLElement>) => void;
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
      {later ? (
        <p className="text-caption text-muted-foreground">
          Reminder from <time dateTime={action.remindFrom}>{formatDate(action.remindFrom)}</time>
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
        <div className="ml-auto flex gap-1">
          <Button
            variant="ghost"
            size="icon"
            aria-label={`Edit '${action.title}'`}
            onClick={onEdit}
          >
            <EditIcon aria-hidden />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="text-destructive"
            aria-label={`Delete '${action.title}'`}
            onClick={onRemove}
          >
            <DeleteIcon aria-hidden />
          </Button>
        </div>
      </div>
    </li>
  );
}

/** Goes in the top bar. The bell shows how many things are waiting; the panel lists them. */
export function UserActionAlerts() {
  const { loaded, data, reload } = useEditableData(queryKeys.userActions, loadActions);
  const [open, setOpen] = useState(false);
  const [pendingId, setPendingId] = useState<number>();
  // The target stays while the dialog closes, so its form does not change as it fades out.
  const [editing, setEditing] = useState<{ open: boolean; action: UserAction | null }>();
  const focus = useSectionFocus();
  const [deleting, setDeleting] = useState<UserAction | null>(null);
  // Where focus goes when the delete question closes: back to its button, or to the title once the row is gone.
  const afterDelete = useRef<HTMLElement>(null);
  const { due, later } = splitByReminder(data?.actions ?? [], data?.today ?? '');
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
  const firstCount = loaded.state === 'ok' ? due.length : 0;
  useEffect(() => {
    if (announced.current || firstCount === 0) return;
    announced.current = true;
    toast(`You have ${plural(firstCount, 'manual task')}`, {
      description: 'See them from the bell icon at the top.',
      // At the top it would cover the bell it points to.
      position: 'bottom-center',
    });
  }, [firstCount]);

  const setCompleted = useWrite<
    { action: UserAction },
    { action: UserAction; completed: boolean },
    ActionList
  >(({ action, completed }) => userActionApi.setCompleted(action.id, completed), {
    list: queryKeys.userActions,
    // The row stays, marked busy, until the server answers: another click must not complete a second one.
    applied: (list, { action }, { completed }) =>
      completed ? without(list, action.id) : withSaved(list, action),
  });
  const key = useCreateKey();
  const saveAction = useWrite<
    { action: UserAction },
    { id: number | undefined; input: UserActionInput },
    ActionList
  >(
    ({ id, input }) =>
      id === undefined
        ? userActionApi.create(input, key.headersFor('/api/user-actions', input))
        : userActionApi.update(id, input),
    { list: queryKeys.userActions, applied: (list, { action }) => withSaved(list, action) },
  );
  const removeAction = useWrite<void, UserAction, ActionList>(
    async (action) => {
      try {
        await userActionApi.remove(action.id);
      } catch (error) {
        // Already gone counts as deleted; anything else keeps the dialog open with the reason.
        if (!(error instanceof RequestError && error.status === 404)) throw error;
      }
    },
    { list: queryKeys.userActions, applied: (list, _data, action) => without(list, action.id) },
  );

  const undo = async (action: UserAction) => {
    try {
      await setCompleted.mutateAsync({ action, completed: false });
    } catch (error) {
      toast.error(errorText(error, 'Could not undo'));
    }
  };

  const complete = async (action: UserAction) => {
    setPendingId(action.id);
    try {
      // Gone once the server answered, even if refreshing the list then fails.
      await setCompleted.mutateAsync({ action, completed: true });
      toastWithUndo({ message: 'Marked as done', onUndo: () => void undo(action) });
      // The button is gone with its row, so focus goes to the panel title.
      focus.afterRemoval();
    } catch (error) {
      toast.error(errorText(error, 'Could not mark as done'));
      // It may already be gone; the refreshed list then says what is true.
    } finally {
      setPendingId(undefined);
    }
  };

  const openForm = (event: MouseEvent<HTMLElement>, action: UserAction | null) => {
    focus.remember(event);
    setEditing({ open: true, action });
  };
  const closeForm = () => setEditing((current) => current && { ...current, open: false });
  const save = async (input: UserActionInput) => {
    await saveAction.mutateAsync({ id: editing?.action?.id, input });
    key.done();
    closeForm();
    toast.success('Saved the manual task');
  };
  const remove = async (action: UserAction) => {
    try {
      await removeAction.mutateAsync(action);
    } catch (error) {
      toast.error(errorText(error, 'Could not delete the manual task'));
      throw error;
    }
    toast.success('Deleted the manual task');
    afterDelete.current = focus.heading.current;
  };

  const count = due.length;
  const rows = (items: UserAction[], areLater: boolean) => (
    <ul className="flex flex-col gap-3">
      {items.map((action) => (
        <ActionItem
          key={action.id}
          action={action}
          later={areLater}
          pending={pendingId !== undefined}
          busy={pendingId === action.id}
          onComplete={() => void complete(action)}
          onEdit={(event) => openForm(event, action)}
          onRemove={(event) => {
            afterDelete.current = event.currentTarget;
            setDeleting(action);
          }}
        />
      ))}
    </ul>
  );
  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) return;
        // Someone who opened the panel has seen it; a task added there is not news.
        announced.current = true;
        reload();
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
      <SheetContent
        side="right"
        className="w-full sm:max-w-md"
        // The Undo toast lies outside the panel; pressing it must not close the panel.
        onPointerDownOutside={(event) => {
          if ((event.target as Element).closest('[data-sonner-toaster]')) event.preventDefault();
        }}
      >
        <SheetHeader className="border-b">
          <SheetTitle ref={focus.heading} tabIndex={-1} className="outline-none">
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
          {count > 0 ? rows(due, false) : null}
          {later.length > 0 ? (
            <>
              <h3 className="text-body-sm font-semibold">Later</h3>
              {rows(later, true)}
            </>
          ) : null}
          {data ? (
            <Button variant="outline" className="w-fit" onClick={(event) => openForm(event, null)}>
              <AddIcon aria-hidden />
              Add manual task
            </Button>
          ) : null}
        </div>
        <ConfirmDelete
          item={deleting}
          label={(action) => `'${action.title}'`}
          description="This cannot be undone."
          onConfirm={remove}
          onClose={() => setDeleting(null)}
          returnFocusRef={afterDelete}
        />
        {editing && data ? (
          <Suspense fallback={null}>
            <UserActionDialog
              open={editing.open}
              action={editing.action}
              today={data.today}
              onSubmit={save}
              onClose={closeForm}
              onCloseAutoFocus={focus.restore}
            />
          </Suspense>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}
