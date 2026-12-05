import { Link } from 'react-router';

import { type CertificationPaths, examCountdown, upcomingExams } from '../certification-data';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card';
import { Notice } from '../components/ui/notice';
import { SkeletonList } from '../components/ui/skeleton';
import { formatDate } from '../lib/format';
import { errorText } from '../lib/use-notice';
import { queryKeys } from '../query-keys';
import { useData } from '../use-data';
import { loadList } from './shared-data';

/** Dashboard card: the nearest target exams that are still ahead. */
export function UpcomingExams({ paths }: { paths: CertificationPaths }) {
  const loaded = useData(queryKeys.goals, loadList);
  const exams = loaded.state === 'ok' ? upcomingExams(loaded.data.certifications) : [];
  return (
    <Card>
      <CardHeader>
        <CardTitle asHeading="h2" className="text-body">
          Upcoming exams
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {loaded.state === 'loading' ? <SkeletonList rows={2} /> : null}
        {loaded.state === 'error' ? (
          <Notice
            notice={{
              kind: 'error',
              text: errorText(loaded.error, 'Could not load the target exams'),
            }}
          />
        ) : null}
        {loaded.state === 'ok' && exams.length === 0 ? (
          <p className="text-body-sm break-keep text-muted-foreground">
            No upcoming exams. Set an exam date on a certification goal and it shows up here.
          </p>
        ) : null}
        {exams.length > 0 ? (
          <ul className="flex flex-col divide-y">
            {exams.map((item) => (
              <li
                key={item.id}
                className="flex items-center justify-between gap-3 py-2 first:pt-0 last:pb-0"
              >
                <div className="flex min-w-0 flex-col">
                  <Link
                    to={paths.detail(item.id)}
                    className="truncate font-medium underline-offset-4 outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50"
                  >
                    {item.name}
                  </Link>
                  <time
                    dateTime={item.targetExamDate ?? undefined}
                    className="text-caption text-muted-foreground"
                  >
                    {item.targetExamDate ? formatDate(item.targetExamDate) : null}
                  </time>
                </div>
                <strong className="shrink-0 text-body-sm font-semibold">
                  {examCountdown(item.daysUntilExam)}
                </strong>
              </li>
            ))}
          </ul>
        ) : null}
        <Link
          to={paths.list}
          className="w-fit text-body-sm text-primary underline-offset-4 outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50"
        >
          View all certification goals
        </Link>
      </CardContent>
    </Card>
  );
}
