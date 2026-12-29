import { Link } from 'react-router';

import {
  type Certification,
  certificationApi,
  type CertificationPaths,
  pastExams,
} from '../certification-data';
import { Button } from '../components/ui/button';
import { Card, CardContent } from '../components/ui/card';
import { examAttemptApi } from '../exam-attempt-data';
import { formatDate } from '../lib/format';
import { queryKeys } from '../query-keys';
import { useData } from '../use-data';

/**
 * #409 Today page: asks for the result of an exam whose date has passed. Shows nothing while it loads or when it cannot
 * load: the list below reports a server that does not answer.
 */
export function ExamResults({ paths }: { paths: CertificationPaths }) {
  const goals = useData(queryKeys.goals, () => certificationApi.list());
  if (goals.state !== 'ok') return null;
  return pastExams(goals.data.certifications).map((goal) => (
    <ExamResult key={goal.id} goal={goal} paths={paths} />
  ));
}

function ExamResult({
  goal,
  paths,
}: {
  goal: Certification & { targetExamDate: string };
  paths: CertificationPaths;
}) {
  const attempts = useData(queryKeys.attempts(goal.id), () => examAttemptApi.list(goal.id));
  if (attempts.state !== 'ok') return null;
  if (attempts.data.attempts.some((attempt) => attempt.examDate >= goal.targetExamDate))
    return null;
  return (
    <Card>
      <CardContent className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 flex-col">
          <p className="font-medium break-keep">Exam date passed: record the result</p>
          <p className="flex gap-2 text-caption text-muted-foreground">
            <span className="truncate">{goal.name}</span>
            <time dateTime={goal.targetExamDate} className="shrink-0">
              {formatDate(goal.targetExamDate)}
            </time>
          </p>
        </div>
        <Button asChild variant="outline" className="shrink-0">
          <Link
            to={`${paths.detail(goal.id)}?record=result`}
            aria-label={`Record the result of ${goal.name}`}
          >
            Record result
          </Link>
        </Button>
      </CardContent>
    </Card>
  );
}
