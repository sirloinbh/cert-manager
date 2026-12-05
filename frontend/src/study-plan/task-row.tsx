import { type MouseEvent, useId } from 'react';

import { deadlineCountdown } from '../certification-data';
import { Button } from '../components/ui/button';
import { Checkbox } from '../components/ui/checkbox';
import { ConfirmDialog } from '../components/ui/confirm-dialog';
import { Label } from '../components/ui/label';
import { formatDate } from '../lib/format';
import { DeleteIcon, EditIcon } from '../lib/icons';
import { cn } from '../lib/utils';
import { isOverdue, type StudyTask } from '../study-plan-data';

export function TaskRow({
  task,
  busy,
  onCheck,
  onEdit,
  onRemove,
}: {
  task: StudyTask;
  busy: boolean;
  onCheck: (completed: boolean) => void;
  onEdit: (event: MouseEvent<HTMLElement>) => void;
  onRemove: () => Promise<unknown>;
}) {
  const id = useId();
  const done = task.completedAt !== null;
  return (
    <li className="flex items-center justify-between gap-3 py-2 first:pt-0 last:pb-0">
      <div className="flex min-w-0 items-start gap-3">
        <Checkbox
          id={id}
          className={cn('mt-1', busy && 'opacity-60')}
          checked={done}
          aria-busy={busy || undefined}
          aria-disabled={busy || undefined}
          onCheckedChange={(next) => onCheck(next === true)}
        />
        <div className="flex min-w-0 flex-col gap-1">
          <Label
            htmlFor={id}
            className={cn(
              'text-body leading-normal font-normal wrap-anywhere break-keep',
              done && 'text-muted-foreground line-through',
            )}
          >
            {task.title}
          </Label>
          {task.dueDate !== null && task.daysUntilDue !== null ? (
            <p className="text-caption text-muted-foreground">
              <time dateTime={task.dueDate}>{formatDate(task.dueDate)}</time>
              {done ? null : (
                <span className={cn(isOverdue(task) && 'font-medium text-destructive')}>
                  {' · '}
                  {deadlineCountdown(task.daysUntilDue)}
                </span>
              )}
            </p>
          ) : null}
        </div>
      </div>
      <div className="flex shrink-0 gap-1">
        <Button variant="ghost" size="icon" aria-label={`Edit ${task.title}`} onClick={onEdit}>
          <EditIcon aria-hidden />
        </Button>
        <ConfirmDialog
          title="Delete this task?"
          description={
            <span className="wrap-anywhere break-keep">
              {`This deletes '${task.title}'. This cannot be undone.`}
            </span>
          }
          onConfirm={onRemove}
          trigger={
            <Button
              variant="ghost"
              size="icon"
              className="text-destructive"
              aria-label={`Delete ${task.title}`}
            >
              <DeleteIcon aria-hidden />
            </Button>
          }
        />
      </div>
    </li>
  );
}
