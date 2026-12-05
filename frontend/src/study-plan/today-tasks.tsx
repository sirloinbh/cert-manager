import { Link } from 'react-router';

import { type CertificationPaths, deadlineCountdown } from '../certification-data';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card';
import { Notice } from '../components/ui/notice';
import { SkeletonList } from '../components/ui/skeleton';
import { errorText } from '../lib/use-notice';
import { cn } from '../lib/utils';
import { queryKeys } from '../query-keys';
import { isOverdue, studyPlanApi } from '../study-plan-data';
import { useData } from '../use-data';

const loadToday = () => studyPlanApi.today();

/** Dashboard card: unfinished tasks due today or earlier. */
export function TodayTasks({ paths }: { paths: CertificationPaths }) {
  const loaded = useData(queryKeys.todayTasks, loadToday);
  const tasks = loaded.state === 'ok' ? loaded.data.tasks : [];
  return (
    <Card>
      <CardHeader>
        <CardTitle asHeading="h2" className="text-body">
          Today’s tasks
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {loaded.state === 'loading' ? <SkeletonList rows={2} /> : null}
        {loaded.state === 'error' ? (
          <Notice
            notice={{ kind: 'error', text: errorText(loaded.error, 'Could not load the tasks') }}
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
              <li
                key={task.id}
                className="flex items-center justify-between gap-3 py-2 first:pt-0 last:pb-0"
              >
                <div className="flex min-w-0 flex-col">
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
