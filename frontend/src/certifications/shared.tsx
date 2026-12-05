import { type Certification, examCountdown, statusLabels } from '../certification-data';
import { Badge } from '../components/ui/badge';
import { formatDate, plural } from '../lib/format';
import { cn } from '../lib/utils';
import { statusVariant } from './shared-data';

export function StatusBadge({ status }: { status: Certification['status'] }) {
  return <Badge variant={statusVariant[status]}>{statusLabels[status]}</Badge>;
}

export function ExamDate({ item }: { item: Certification }) {
  if (item.targetExamDate === null)
    return <span className="text-muted-foreground">Exam date not set</span>;
  return (
    <>
      <time dateTime={item.targetExamDate}>{formatDate(item.targetExamDate)}</time>
      {' · '}
      <strong
        className={cn('font-medium', (item.daysUntilExam ?? 0) < 0 && 'text-muted-foreground')}
      >
        {examCountdown(item.daysUntilExam)}
      </strong>
    </>
  );
}

/** Study plan progress and the target, for a goal still to earn. */
export function ToEarnDetails({
  item,
  progress,
}: {
  item: Certification;
  progress: { done: number; total: number } | undefined;
}) {
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-body-sm">
      <dt className="text-muted-foreground">Target score</dt>
      <dd>{item.targetScore === null ? 'Not set' : item.targetScore}</dd>
      <dt className="text-muted-foreground">Study plan</dt>
      <dd>
        {progress
          ? `${progress.done} of ${plural(progress.total, 'task')} done`
          : 'No study plan yet'}
      </dd>
    </dl>
  );
}
