import { Link } from 'react-router';

import { type CertificationPaths, deadlineCountdown } from '../certification-data';
import { ErrorState } from '../components/error-state/error-state';
import { toastWithUndo } from '../components/toasts/toasts';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card';
import { Checkbox } from '../components/ui/checkbox';
import { SkeletonList } from '../components/ui/skeleton';
import { toast } from '../components/ui/sonner';
import { errorText } from '../lib/use-notice';
import { cn } from '../lib/utils';
import { queryKeys } from '../query-keys';
import { isOverdue, studyPlanApi, type TodayTask } from '../study-plan-data';
import { useData, useWrite } from '../use-data';
import { useSectionFocus } from '../use-section-focus';

type TodayList = Awaited<ReturnType<typeof studyPlanApi.today>>;

const loadToday = () => studyPlanApi.today();

/** Today page: unfinished tasks due today or earlier. A checked task leaves the list, so its toast offers Undo (#408). */
export function TodayTasks({ paths }: { paths: CertificationPaths }) {
  const loaded = useData(queryKeys.todayTasks, loadToday);
  const tasks = loaded.state === 'ok' ? loaded.data.tasks : [];
  const focus = useSectionFocus();
  const complete = useWrite<unknown, { task: TodayTask; completed: boolean }, TodayList>(
    ({ task, completed }) => studyPlanApi.setCompleted(task.id, completed),
    {
      list: queryKeys.todayTasks,
      // The refresh that follows puts a task that came back in its place.
      optimistic: (list, { task, completed }) => {
        const others = list.tasks.filter((item) => item.id !== task.id);
        return { ...list, tasks: completed ? others : [task, ...others] };
      },
      // The goal's study plan is under `goals`; the week and the progress are under `tasks`.
      invalidate: [queryKeys.tasks, queryKeys.goals],
    },
  );
  const setCompleted = async (task: TodayTask, completed: boolean) => {
    try {
      await complete.mutateAsync({ task, completed });
      return true;
    } catch (error) {
      toast.error(errorText(error, 'Could not save the task'));
      return false;
    }
  };
  const check = async (task: TodayTask) => {
    if (!(await setCompleted(task, true))) return;
    focus.afterRemoval();
    toastWithUndo({
      message: `Completed '${task.title}'`,
      onUndo: () => void setCompleted(task, false),
    });
  };
  return (
    <Card>
      <CardHeader>
        <CardTitle
          asHeading="h2"
          ref={focus.heading}
          tabIndex={-1}
          className="text-body outline-none"
        >
          Today’s tasks
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {loaded.state === 'loading' ? <SkeletonList rows={2} /> : null}
        {loaded.state === 'error' ? (
          <ErrorState
            error={loaded.error}
            fallback="Could not load the tasks"
            onRetry={loaded.retry}
          />
        ) : null}
        {loaded.state === 'ok' && tasks.length === 0 ? (
          <p className="text-body-sm break-keep text-muted-foreground">
            No tasks for today. Set a due date on a task in a study plan and it shows up here.
          </p>
        ) : null}
        {tasks.length > 0 ? (
          <ul className="flex flex-col divide-y">
            {tasks.map((task) => (
              <li key={task.id} className="flex items-center gap-3 py-2 first:pt-0 last:pb-0">
                <Checkbox
                  checked={false}
                  aria-label={`Complete ${task.title}`}
                  onCheckedChange={() => void check(task)}
                />
                <div className="flex min-w-0 flex-1 flex-col">
                  <Link
                    to={paths.detail(task.certificationId)}
                    className="truncate font-medium underline-offset-4 outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50"
                  >
                    {task.title}
                  </Link>
                  <span className="truncate text-caption text-muted-foreground">
                    {task.certificationName}
                  </span>
                </div>
                {task.daysUntilDue === null ? null : (
                  <strong
                    className={cn(
                      'shrink-0 text-body-sm font-semibold',
                      isOverdue(task) && 'text-destructive',
                    )}
                  >
                    {deadlineCountdown(task.daysUntilDue)}
                  </strong>
                )}
              </li>
            ))}
          </ul>
        ) : null}
      </CardContent>
    </Card>
  );
}
