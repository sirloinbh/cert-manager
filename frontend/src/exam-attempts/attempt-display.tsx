import { deadlineCountdown } from '../certification-data';
import { Badge } from '../components/ui/badge';
import { type ExamAttempt, expiryLabels, type ExpiryState } from '../exam-attempt-data';
import { formatDate } from '../lib/format';
import { expiryVariant } from './attempt-data';

export function ExpiryBadge({ state }: { state: ExpiryState }) {
  return <Badge variant={expiryVariant[state]}>{expiryLabels[state]}</Badge>;
}

export function ExpiryLine({ attempt, state }: { attempt: ExamAttempt; state: ExpiryState }) {
  return (
    <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-body-sm">
      <ExpiryBadge state={state} />
      {attempt.expiresOn !== null && attempt.daysUntilExpiry !== null ? (
        <span>
          <time dateTime={attempt.expiresOn}>{formatDate(attempt.expiresOn)}</time>
          {' · '}
          {deadlineCountdown(attempt.daysUntilExpiry)}
        </span>
      ) : null}
    </p>
  );
}
