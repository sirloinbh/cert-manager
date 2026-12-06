import { Link } from 'react-router';

import { type CertificationPaths, deadlineCountdown } from '../certification-data';
import { ErrorState } from '../components/error-state/error-state';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card';
import { SkeletonList } from '../components/ui/skeleton';
import { examAttemptApi, expiringSoon, expiryState } from '../exam-attempt-data';
import { formatDate } from '../lib/format';
import { queryKeys } from '../query-keys';
import { useData } from '../use-data';
import { ExpiryBadge, ValidityBar } from './attempt-display';

const loadLatest = () => examAttemptApi.latest();

/** Dashboard card: goals whose newest result has expired or expires within 90 days. */
export function ExpiringCertifications({ paths }: { paths: CertificationPaths }) {
  const loaded = useData(queryKeys.latestAttempts, loadLatest);
  const attempts = loaded.state === 'ok' ? expiringSoon(loaded.data.attempts) : [];
  return (
    <Card>
      <CardHeader>
        <CardTitle asHeading="h2" className="text-body">
          Expiring soon
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {loaded.state === 'loading' ? <SkeletonList rows={2} /> : null}
        {loaded.state === 'error' ? (
          <ErrorState
            error={loaded.error}
            fallback="Could not load the expiry dates"
            onRetry={loaded.retry}
          />
        ) : null}
        {loaded.state === 'ok' && attempts.length === 0 ? (
          <p className="text-body-sm break-keep text-muted-foreground">
            No certifications are close to expiring. They show up here when 90 days or fewer remain.
          </p>
        ) : null}
        {attempts.length > 0 ? (
          <ul className="flex flex-col divide-y">
            {attempts.map((attempt) => (
              <li
                key={attempt.id}
                className="flex items-center justify-between gap-3 py-2 first:pt-0 last:pb-0"
              >
                <div className="flex min-w-0 flex-col">
                  <Link
                    to={paths.detail(attempt.certificationId)}
                    className="truncate font-medium underline-offset-4 outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50"
                  >
                    {attempt.name}
                  </Link>
                  <span className="text-caption text-muted-foreground">
                    <time dateTime={attempt.expiresOn ?? undefined}>
                      {attempt.expiresOn ? formatDate(attempt.expiresOn) : null}
                    </time>
                    {attempt.daysUntilExpiry === null
                      ? null
                      : ` · ${deadlineCountdown(attempt.daysUntilExpiry)}`}
                  </span>
                  <ValidityBar
                    attempt={attempt}
                    state={expiryState(attempt, attempt.validityKind) ?? 'soon'}
                  />
                </div>
                <ExpiryBadge state={expiryState(attempt, attempt.validityKind) ?? 'soon'} />
              </li>
            ))}
          </ul>
        ) : null}
      </CardContent>
    </Card>
  );
}
