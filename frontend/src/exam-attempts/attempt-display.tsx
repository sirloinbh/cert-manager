import { deadlineCountdown } from '../certification-data';
import { Badge } from '../components/ui/badge';
import { type ExamAttempt, expiryLabels, type ExpiryState } from '../exam-attempt-data';
import { formatDate } from '../lib/format';
import { cn } from '../lib/utils';
import { expiryVariant } from './attempt-data';

export function ExpiryBadge({ state }: { state: ExpiryState }) {
  return <Badge variant={expiryVariant[state]}>{expiryLabels[state]}</Badge>;
}

const dayMs = 86_400_000;

/**
 * #291 The validity window from the exam day to the last valid day, filled up to today. Only a picture: the badge and
 * the countdown beside it say the same in words, so colour is never the only carrier of the state.
 */
export function ValidityBar({ attempt, state }: { attempt: ExamAttempt; state: ExpiryState }) {
  if (attempt.expiresOn === null || attempt.daysUntilExpiry === null) return null;
  const total = Math.max(
    1,
    Math.round(
      (Date.parse(`${attempt.expiresOn}T00:00:00Z`) - Date.parse(`${attempt.examDate}T00:00:00Z`)) /
        dayMs,
    ),
  );
  const elapsed = Math.min(total, Math.max(0, total - attempt.daysUntilExpiry));
  return (
    <div
      aria-hidden="true"
      data-slot="validity-bar"
      data-state={state}
      className="h-2 rounded bg-muted"
    >
      <div
        className={cn(
          'h-2 rounded',
          state === 'expired' ? 'bg-destructive' : state === 'soon' ? 'bg-warning' : 'bg-success',
        )}
        style={{ width: `${Math.round((elapsed / total) * 100)}%` }}
      />
    </div>
  );
}

export function ExpiryLine({ attempt, state }: { attempt: ExamAttempt; state: ExpiryState }) {
  return (
    <div className="flex flex-col gap-2">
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
      <ValidityBar attempt={attempt} state={state} />
    </div>
  );
}
