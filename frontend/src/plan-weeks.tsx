import { useState } from 'react';
import { Link } from 'react-router';

import { certificationApi, type CertificationPaths } from './certification-data';
import { ErrorState } from './components/error-state/error-state';
import { Heatmap } from './components/month-calendar/heatmap';
import { addDays, weekDays, weekStart } from './components/period-nav/periods';
import { Button } from './components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from './components/ui/card';
import { SkeletonList } from './components/ui/skeleton';
import { formatDate } from './lib/format';
import { plural } from './lib/format';
import { ConfirmIcon } from './lib/icons';
import { queryKeys } from './query-keys';
import { studyPlanApi } from './study-plan-data';
import { useData } from './use-data';
import { upcomingWeeks, weekTitle } from './week-range';

const weekCount = 12;

const weekdayName = (day: string) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' });

const loadGoals = () => certificationApi.list();

const linkClass =
  'truncate font-medium underline-offset-4 outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50';

// One week (#217): the exams and the study tasks of each day, Sunday to Saturday. Earlier and later weeks can be opened.
export function Week({ today, paths }: { today: string; paths: CertificationPaths }) {
  const thisWeek = weekStart(today);
  const [start, setStart] = useState(thisWeek);
  const days = weekDays(start);
  const first = days[0];
  const last = days[6];
  if (first === undefined || last === undefined) throw new Error('A week has seven days');
  const tasks = useData(queryKeys.taskRange(first, last), () => studyPlanApi.range(first, last));
  const goals = useData(queryKeys.goals, loadGoals);
  const failed = tasks.state === 'error' || goals.state === 'error';
  const ready = tasks.state === 'ok' && goals.state === 'ok';
  const exams =
    goals.state === 'ok'
      ? goals.data.certifications.filter(
          (item) => item.targetExamDate !== null && days.includes(item.targetExamDate),
        )
      : [];
  return (
    <Card>
      <CardHeader>
        <CardTitle asHeading="h2" className="text-body">
          {weekTitle(start)}
        </CardTitle>
        <div className="flex flex-wrap gap-2 pt-2">
          <Button
            type="button"
            variant="outline"
            aria-label="Previous week"
            onClick={() => setStart(addDays(start, -7))}
          >
            Previous
          </Button>
          {start !== thisWeek ? (
            <Button type="button" variant="outline" onClick={() => setStart(thisWeek)}>
              This week
            </Button>
          ) : null}
          <Button
            type="button"
            variant="outline"
            aria-label="Next week"
            onClick={() => setStart(addDays(start, 7))}
          >
            Next
          </Button>
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {!ready && !failed ? <SkeletonList rows={3} /> : null}
        {failed ? (
          <ErrorState
            error={tasks.state === 'error' ? tasks.error : goals.state === 'error' && goals.error}
            fallback="Could not load the week"
            onRetry={() => {
              if (tasks.state === 'error') tasks.retry();
              if (goals.state === 'error') goals.retry();
            }}
          />
        ) : null}
        {ready ? (
          <ul className="flex flex-col divide-y">
            {days.map((day) => {
              const dayTasks = tasks.data.tasks.filter((task) => task.dueDate === day);
              const dayExams = exams.filter((item) => item.targetExamDate === day);
              return (
                <li key={day} aria-label={`${weekdayName(day)} ${day}`} className="py-3 first:pt-0">
                  <div className="flex flex-wrap items-baseline gap-2">
                    <strong>{weekdayName(day)}</strong>
                    <time dateTime={day} className="text-caption text-muted-foreground">
                      {formatDate(day)}
                      {day === today ? ' · Today' : ''}
                    </time>
                  </div>
                  {dayExams.length === 0 && dayTasks.length === 0 ? (
                    <p className="text-body-sm text-muted-foreground">Nothing planned</p>
                  ) : null}
                  {dayExams.map((item) => (
                    <p key={`exam-${item.id}`} className="flex items-center gap-1 text-body-sm">
                      <span className="shrink-0">Exam:</span>
                      <Link to={paths.detail(item.id)} className={linkClass}>
                        {item.name}
                      </Link>
                    </p>
                  ))}
                  {dayTasks.map((task) => (
                    <p key={task.id} className="flex items-center gap-2 text-body-sm break-keep">
                      {task.completedAt === null ? null : (
                        <ConfirmIcon className="size-4 shrink-0" aria-label="Done" />
                      )}
                      <Link to={paths.detail(task.certificationId)} className={linkClass}>
                        {task.title}
                      </Link>
                      <span className="truncate text-caption text-muted-foreground">
                        {task.certificationName}
                      </span>
                    </p>
                  ))}
                </li>
              );
            })}
          </ul>
        ) : null}
      </CardContent>
    </Card>
  );
}

// The next 12 weeks side by side (#217), starting with this week: the study tasks done and in all, and the exams, of each.
export function Weeks({ today }: { today: string }) {
  const first = weekStart(today);
  const last = addDays(first, 7 * weekCount - 1);
  const tasks = useData(queryKeys.taskRange(first, last), () => studyPlanApi.range(first, last));
  const goals = useData(queryKeys.goals, loadGoals);
  const failed = tasks.state === 'error' || goals.state === 'error';
  const weeks =
    tasks.state === 'ok' && goals.state === 'ok'
      ? upcomingWeeks(
          tasks.data.tasks,
          goals.data.certifications.map((item) => item.targetExamDate),
          today,
          weekCount,
        )
      : undefined;
  const most = Math.max(1, ...(weeks ?? []).map((week) => week.tasks));
  // #290 Tasks due on each day, for the heatmap; the week list below is its text version.
  const perDay: Record<string, number> = {};
  for (const task of tasks.state === 'ok' ? tasks.data.tasks : []) {
    if (task.dueDate !== null) perDay[task.dueDate] = (perDay[task.dueDate] ?? 0) + 1;
  }
  return (
    <Card>
      <CardHeader>
        <CardTitle asHeading="h2" className="text-body">
          Next {weekCount} weeks
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {!weeks && !failed ? <SkeletonList rows={3} /> : null}
        {failed ? (
          <ErrorState
            error={tasks.state === 'error' ? tasks.error : goals.state === 'error' && goals.error}
            fallback="Could not load the weeks"
            onRetry={() => {
              if (tasks.state === 'error') tasks.retry();
              if (goals.state === 'error') goals.retry();
            }}
          />
        ) : null}
        {weeks ? (
          <Heatmap
            label="Study tasks due per day"
            unit="tasks"
            values={perDay}
            bands={[1, 3, 5]}
            from={first}
            to={last}
          />
        ) : null}
        {weeks ? (
          <ul className="flex flex-col divide-y">
            {weeks.map((week) => (
              <li key={week.start} className="py-3 first:pt-0">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <strong>{weekTitle(week.start)}</strong>
                  <span className="text-body-sm text-muted-foreground">
                    {week.tasks === 0
                      ? 'No tasks'
                      : `${week.done} of ${plural(week.tasks, 'task')} done`}
                    {week.exams > 0 ? ` · ${plural(week.exams, 'exam')}` : ''}
                  </span>
                </div>
                <div aria-hidden="true" className="mt-2 h-2 rounded bg-muted">
                  <div
                    className="h-2 rounded bg-primary"
                    style={{ width: `${Math.round((week.tasks / most) * 100)}%` }}
                  />
                </div>
              </li>
            ))}
          </ul>
        ) : null}
      </CardContent>
    </Card>
  );
}

const loadProgress = () => studyPlanApi.progress();

// The dashboard card (#217): how many study tasks of each goal are done.
export function PlanProgress({ paths }: { paths: CertificationPaths }) {
  const loaded = useData(queryKeys.taskProgress, loadProgress);
  const goals = loaded.state === 'ok' ? loaded.data.goals : [];
  return (
    <Card>
      <CardHeader>
        <CardTitle asHeading="h2" className="text-body">
          Study plan progress
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {loaded.state === 'loading' ? <SkeletonList rows={2} /> : null}
        {loaded.state === 'error' ? (
          <ErrorState
            error={loaded.error}
            fallback="Could not load the plan progress"
            onRetry={loaded.retry}
          />
        ) : null}
        {loaded.state === 'ok' && goals.length === 0 ? (
          <p className="text-body-sm break-keep text-muted-foreground">
            No study plans yet. Add stages and tasks to a certification goal and its progress shows
            up here.
          </p>
        ) : null}
        {goals.length > 0 ? (
          <ul className="flex flex-col divide-y">
            {goals.map((goal) => (
              <li key={goal.certificationId} className="py-3 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <Link to={paths.detail(goal.certificationId)} className={linkClass}>
                    {goal.certificationName}
                  </Link>
                  <span className="text-body-sm text-muted-foreground">
                    {goal.done} of {plural(goal.total, 'task')} done
                  </span>
                </div>
                <div aria-hidden="true" className="mt-2 h-2 rounded bg-muted">
                  <div
                    className="h-2 rounded bg-primary"
                    style={{ width: `${Math.round((goal.done / goal.total) * 100)}%` }}
                  />
                </div>
              </li>
            ))}
          </ul>
        ) : null}
      </CardContent>
    </Card>
  );
}
