import { Award } from 'lucide-react';
import { Link, useSearchParams } from 'react-router';

import {
  asCertificationView,
  categoryLabels,
  type CertificationPaths,
  certificationViews,
  groupByCategory,
  inView,
} from '../certification-data';
import { Button } from '../components/ui/button';
import { EmptyState } from '../components/ui/empty-state';
import { Notice } from '../components/ui/notice';
import { PageHeader } from '../components/ui/page-header';
import { SegmentedControl } from '../components/ui/segmented-control';
import { SkeletonList } from '../components/ui/skeleton';
import { AddIcon } from '../lib/icons';
import { errorText } from '../lib/use-notice';
import { queryKeys } from '../query-keys';
import { useData } from '../use-data';
import { useGradeScales } from '../use-grade-scales';
import { ExamDate, StatusBadge, ToEarnDetails } from './shared';
import { goalSummary, loadList, loadProgress } from './shared-data';

export function CertificationList({ paths }: { paths: CertificationPaths }) {
  const loaded = useData(queryKeys.goals, loadList);
  const progressLoaded = useData(queryKeys.taskProgress, loadProgress);
  const { scales } = useGradeScales();
  const [params, setParams] = useSearchParams();
  const view = asCertificationView(params.get('view'));
  const progressByGoal = new Map(
    progressLoaded.state === 'ok'
      ? progressLoaded.data.goals.map((goal) => [goal.certificationId, goal])
      : [],
  );
  const shown = loaded.state === 'ok' ? inView(loaded.data.certifications, view) : [];
  const addButton = (
    <Button asChild>
      <Link to={paths.create}>
        <AddIcon aria-hidden />
        Add goal
      </Link>
    </Button>
  );
  return (
    <section aria-labelledby="page-title" className="flex flex-col gap-6">
      <PageHeader title="Certifications" actions={addButton} />
      {loaded.state === 'loading' ? <SkeletonList rows={3} /> : null}
      {loaded.state === 'error' ? (
        <Notice
          notice={{
            kind: 'error',
            text: errorText(loaded.error, 'Could not load the goals'),
          }}
        />
      ) : null}
      {loaded.state === 'ok' && loaded.data.certifications.length > 0 ? (
        <SegmentedControl
          label="Certification view"
          options={certificationViews}
          value={view}
          onValueChange={(next) =>
            setParams(next === 'to-earn' ? {} : { view: next }, { replace: true })
          }
        />
      ) : null}
      {loaded.state === 'ok' && loaded.data.certifications.length === 0 ? (
        <EmptyState
          className="break-keep"
          icon={<Award />}
          title="No certification goals yet"
          description="Add a certification you want and it is grouped by category in target exam date order."
          action={addButton}
        />
      ) : null}
      {loaded.state === 'ok' && loaded.data.certifications.length > 0 && shown.length === 0 ? (
        <EmptyState
          className="break-keep"
          icon={<Award />}
          title={view === 'earned' ? 'No earned certifications yet' : 'Nothing left to earn'}
          description={
            view === 'earned'
              ? 'A goal moves here when its status is set to Passed.'
              : 'Every goal is passed. Add a goal to plan the next one.'
          }
        />
      ) : null}
      {loaded.state === 'ok'
        ? groupByCategory(shown).map(({ category, items }) => (
            <section
              key={category}
              aria-labelledby={`category-${category}`}
              className="flex flex-col gap-3"
            >
              <h2 id={`category-${category}`} className="flex items-baseline gap-2">
                {categoryLabels[category]}
                <span className="text-body-sm font-normal text-muted-foreground">
                  {items.length}
                </span>
              </h2>
              <ul className="grid gap-3 lg:grid-cols-2">
                {items.map((item) => (
                  <li
                    key={item.id}
                    className="relative flex flex-col gap-3 rounded-xl border bg-card p-4 text-card-foreground shadow-sm"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex min-w-0 flex-col gap-1">
                        <h3 className="text-body font-semibold break-keep">
                          <Link
                            to={paths.detail(item.id)}
                            className="rounded-sm outline-none after:absolute after:inset-0 after:rounded-xl focus-visible:ring-[3px] focus-visible:ring-ring/50"
                          >
                            {item.name}
                          </Link>
                        </h3>
                        {goalSummary(item, scales) ? (
                          <p className="text-body-sm break-keep text-muted-foreground">
                            {goalSummary(item, scales)}
                          </p>
                        ) : null}
                      </div>
                      <StatusBadge status={item.status} />
                    </div>
                    <p className="text-body-sm">
                      <ExamDate item={item} />
                    </p>
                    {view === 'to-earn' ? (
                      <ToEarnDetails item={item} progress={progressByGoal.get(item.id)} />
                    ) : null}
                  </li>
                ))}
              </ul>
            </section>
          ))
        : null}
    </section>
  );
}
