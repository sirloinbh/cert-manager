import { type Certification } from '../certification-data';
import { examAttemptApi, expiryState, outcomeLabels } from '../exam-attempt-data';
import { resultText } from '../exam-attempts/attempt-data';
import { ExpiryLine } from '../exam-attempts/attempt-display';
import { type GradeScale } from '../grade-scale-data';
import { formatDate } from '../lib/format';
import { queryKeys } from '../query-keys';
import { useData } from '../use-data';

/** #410 What an Earned card is for: when it was earned, with which result, and whether it is still valid. */
export function EarnedDetails({
  item,
  gradeScale,
}: {
  item: Certification;
  gradeScale: GradeScale | undefined;
}) {
  // Every card reads the same query, so there is one request.
  const loaded = useData(queryKeys.latestAttempts, () => examAttemptApi.latest());
  const attempt =
    loaded.state === 'ok'
      ? loaded.data.attempts.find((latest) => latest.certificationId === item.id)
      : undefined;
  if (!attempt)
    return (
      <p className="text-body-sm text-muted-foreground">
        {loaded.state === 'ok'
          ? 'No result recorded'
          : loaded.state === 'error'
            ? 'Could not load the result'
            : 'Loading the result'}
      </p>
    );
  const state = expiryState(attempt, item.validityKind);
  return (
    <>
      <p className="text-body-sm">
        <time dateTime={attempt.examDate}>{formatDate(attempt.examDate)}</time>
        {' · '}
        <strong className="font-medium">
          {resultText(attempt, gradeScale) || outcomeLabels[attempt.outcome]}
        </strong>
      </p>
      {state ? <ExpiryLine attempt={attempt} state={state} /> : null}
    </>
  );
}
