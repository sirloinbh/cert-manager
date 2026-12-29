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
import { examAttemptApi, expiringSoon } from './exam-attempt-data';
import { plural } from './lib/format';
import { queryKeys } from './query-keys';
import { studyPlanApi } from './study-plan-data';
import { useData } from './use-data';

const linkClass =
  'block rounded-xl outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 [&>*]:h-full';

/**
 * #290 The summary's lead cards: days to the next exam, study tasks left this week and certificates close to expiring.
 * Each is a link to where its detail is; a card whose data is still loading or failed shows a dash, and the lists
 * below it keep their own loading and error states.
 */
export function DashboardKpis({ today, paths }: { today: string; paths: CertificationPaths }) {
  const first = weekStart(today);
  const last = addDays(first, 6);
  const goals = useData(queryKeys.goals, () => certificationApi.list());
  const week = useData(queryKeys.taskRange(first, last), () => studyPlanApi.range(first, last));
  const latest = useData(queryKeys.latestAttempts, () => examAttemptApi.latest());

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
                : 'Loading'
            }
          />
        </Link>
      </BentoItem>
      <BentoItem>
        <Link to="/dashboard?view=week" className={linkClass}>
          <KpiCard
            label="Study tasks left this week"
            value={left === undefined ? '–' : String(left)}
            unit={left === undefined ? undefined : left === 1 ? 'task' : 'tasks'}
            foot={
              dueThisWeek
                ? `${dueThisWeek.length - (left ?? 0)} of ${plural(dueThisWeek.length, 'task')} done`
                : 'Loading'
            }
          />
        </Link>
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
                  : 'Loading'
            }
          />
        </Link>
      </BentoItem>
    </BentoGrid>
  );
}
