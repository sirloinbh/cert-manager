import { useRef } from 'react';
import { Link } from 'react-router';

import {
  certificationApi,
  type CertificationPaths,
  deadlineCountdown,
  examCountdown,
  upcomingExams,
} from './certification-data';
import { BentoGrid, BentoItem } from './components/dashboard/grids';
import { KpiCard } from './components/kpi-card/kpi-card';
import { addDays, weekStart } from './components/period-nav/periods';
import { Button } from './components/ui/button';
import { examAttemptApi, expiringSoon } from './exam-attempt-data';
import { plural } from './lib/format';
import { queryKeys } from './query-keys';
import { studyPlanApi } from './study-plan-data';
import { type Loaded, useData } from './use-data';

const linkClass =
  'block rounded-xl outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 [&>*]:h-full';

const missing = ({ state }: Loaded<unknown>) => (state === 'error' ? 'Could not load' : 'Loading');

/**
 * #290 The summary's lead cards: days to the next exam, study tasks left this week and certificates close to expiring.
 * Each is a link to where its detail is; a card whose data is still loading or failed shows a dash and says which. The
 * lists below offer a retry for the goals and attempts; only this row loads the week, so its card has its own (#405).
 */
export function DashboardKpis({ today, paths }: { today: string; paths: CertificationPaths }) {
  const first = weekStart(today);
  const last = addDays(first, 6);
  const goals = useData(queryKeys.goals, () => certificationApi.list());
  const week = useData(queryKeys.taskRange(first, last), () => studyPlanApi.range(first, last));
  const latest = useData(queryKeys.latestAttempts, () => examAttemptApi.latest());

  const weekCard = useRef<HTMLAnchorElement>(null);

  const next = goals.state === 'ok' ? upcomingExams(goals.data.certifications, 1)[0] : undefined;
  const dueThisWeek = week.state === 'ok' ? week.data.tasks : undefined;
  const left = dueThisWeek?.filter((task) => task.completedAt === null).length;
  const expiring = latest.state === 'ok' ? expiringSoon(latest.data.attempts) : undefined;

  return (
    <BentoGrid aria-label="Summary numbers" role="group">
      <BentoItem>
        <Link to={next ? paths.detail(next.id) : paths.list} className={linkClass}>
          <KpiCard
            label="Days to the next exam"
            value={
              next?.daysUntilExam === undefined || next.daysUntilExam === null
                ? '–'
                : String(next.daysUntilExam)
            }
            unit={next ? 'days' : undefined}
            foot={
              goals.state === 'ok'
                ? next
                  ? `${next.name} · ${examCountdown(next.daysUntilExam)}`
                  : goals.data.certifications.some((item) => item.targetExamDate !== null)
                    ? 'No upcoming exam'
                    : 'No exam date set'
                : missing(goals)
            }
          />
        </Link>
      </BentoItem>
      <BentoItem className="relative">
        <Link ref={weekCard} to="/dashboard?view=week" className={linkClass}>
          <KpiCard
            label="Study tasks left this week"
            value={left === undefined ? '–' : String(left)}
            unit={left === undefined ? undefined : left === 1 ? 'task' : 'tasks'}
            foot={
              dueThisWeek
                ? `${dueThisWeek.length - (left ?? 0)} of ${plural(dueThisWeek.length, 'task')} done`
                : missing(week)
            }
          />
        </Link>
        {week.state === 'error' ? (
          // Beside the link, not in it. The wrapper keeps BentoItem from stretching the button.
          <div className="absolute right-3 bottom-3 h-auto!">
            <Button
              variant="outline"
              size="sm"
              aria-label="Try again to load this week's study tasks"
              onClick={() => {
                week.retry();
                // The button goes away while the week loads.
                weekCard.current?.focus();
              }}
            >
              Try again
            </Button>
          </div>
        ) : null}
      </BentoItem>
      <BentoItem>
        <Link
          to={expiring?.[0] ? paths.detail(expiring[0].certificationId) : paths.list}
          className={linkClass}
        >
          <KpiCard
            label="Certificates expiring soon"
            value={expiring === undefined ? '–' : String(expiring.length)}
            foot={
              expiring?.[0]
                ? `${expiring[0].name} · ${expiring[0].daysUntilExpiry === null ? 'no date' : deadlineCountdown(expiring[0].daysUntilExpiry)}`
                : expiring
                  ? 'None within 90 days'
                  : missing(latest)
            }
          />
        </Link>
      </BentoItem>
    </BentoGrid>
  );
}
