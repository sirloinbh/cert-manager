import { type ReactNode, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';

import {
  categoryLabels,
  type Certification,
  certificationApi,
  type CertificationPaths,
  type Status,
  statusLabels,
  validityText,
} from '../certification-data';
import { ErrorState } from '../components/error-state/error-state';
import { NotFoundPage } from '../components/not-found/not-found-page';
import { Button } from '../components/ui/button';
import { ConfirmDialog } from '../components/ui/confirm-dialog';
import { Notice } from '../components/ui/notice';
import { PageHeader } from '../components/ui/page-header';
import { SkeletonList } from '../components/ui/skeleton';
import { toast } from '../components/ui/sonner';
import { ExamAttempts } from '../exam-attempts/attempts';
import { gradeLabel } from '../grade-scale-data';
import { RequestError } from '../lib/api';
import { DeleteIcon, EditIcon } from '../lib/icons';
import { errorText } from '../lib/use-notice';
import { queryKeys } from '../query-keys';
import { StudyPaceMessage } from '../study-pace';
import { StudyPlan } from '../study-plan/study-plan';
import { type StudyStage } from '../study-plan-data';
import { useData, useWrite } from '../use-data';
import { useGradeScales } from '../use-grade-scales';
import { ExamDate, StatusBadge } from './shared';
import { isNotFound, loadOne, notFoundText } from './shared-data';

function Field({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex flex-col gap-1 border-b py-3 last:border-b-0 sm:grid sm:grid-cols-[9rem_minmax(0,1fr)] sm:gap-4">
      <dt className="text-body-sm text-muted-foreground">{label}</dt>
      <dd className="text-body break-keep whitespace-pre-wrap">{value}</dd>
    </div>
  );
}

export function CertificationDetail({ paths }: { paths: CertificationPaths }) {
  const { id = '' } = useParams();
  const loaded = useData(queryKeys.goal(id), () => loadOne(id));
  const { scales, failed: scalesFailed } = useGradeScales();
  const navigate = useNavigate();
  const setStatus = useWrite(
    (input: { id: number; status: Status }) => certificationApi.setStatus(input.id, input.status),
    { invalidate: [queryKeys.goals, queryKeys.tasks, queryKeys.latestAttempts] },
  );
  const removeGoal = useWrite((id: number) => certificationApi.remove(id), {
    invalidate: [queryKeys.goals, queryKeys.tasks, queryKeys.latestAttempts],
  });
  // The goal as last saved from this page, so the status changes without reloading the attempts below.
  const [changed, setChanged] = useState<Certification>();
  // The study plan as its section shows it, for the pace message under the exam date.
  const [stages, setStages] = useState<StudyStage[]>();

  if (loaded.state !== 'ok') {
    return (
      <section aria-labelledby="page-title" className="flex flex-col gap-6">
        <PageHeader
          backTo={{ to: paths.list, label: 'Certification list' }}
          title="Certification goal"
        />
        {loaded.state === 'loading' ? (
          <SkeletonList rows={4} />
        ) : isNotFound(loaded.error) ? (
          <NotFoundPage
            title="Goal not found"
            message={notFoundText(loaded.error)}
            backTo={{ to: paths.list, label: 'Back to the certification list' }}
          />
        ) : (
          <ErrorState
            error={loaded.error}
            fallback="Could not load the certification goal"
            onRetry={loaded.retry}
          />
        )}
      </section>
    );
  }

  const item = changed?.id === loaded.data.certification.id ? changed : loaded.data.certification;
  const gradeScale = scales.find((scale) => scale.key === item.gradeScale);
  const changeStatus = async (status: Status) => {
    try {
      // Status only: a full PUT would overwrite edits made in another tab.
      const { certification } = await setStatus.mutateAsync({ id: item.id, status });
      setChanged(certification);
      toast.success(`Goal status changed to ${statusLabels[status]}`);
    } catch (error) {
      // The open dialog covers the page, so the reason goes in a toast above it.
      toast.error(errorText(error, 'Could not change the goal status'));
      throw error;
    }
  };
  const remove = async () => {
    try {
      await removeGoal.mutateAsync(item.id);
    } catch (error) {
      // Already gone counts as deleted; anything else keeps the dialog open with the reason.
      if (!(error instanceof RequestError && error.status === 404)) {
        // The open dialog covers the page, so the reason goes in a toast above it.
        toast.error(errorText(error, 'Could not delete the goal'));
        throw error;
      }
    }
    toast.success(`Deleted the '${item.name}' goal`);
    void navigate(paths.list);
  };

  return (
    <section aria-labelledby="page-title" className="flex flex-col gap-6">
      <PageHeader
        backTo={{ to: paths.list, label: 'Certification list' }}
        title={item.name}
        actions={
          <>
            <Button asChild variant="outline">
              <Link to={paths.edit(item.id)}>
                <EditIcon aria-hidden />
                Edit
              </Link>
            </Button>
            <ConfirmDialog
              title="Delete this goal?"
              description={
                <span className="break-keep">
                  {`This deletes the '${item.name}' goal. Its exam attempts and study plan are deleted too, and this cannot be undone.`}
                </span>
              }
              onConfirm={remove}
              trigger={
                <Button variant="outline" className="text-destructive">
                  <DeleteIcon aria-hidden />
                  Delete
                </Button>
              }
            />
          </>
        }
      />
      <dl className="rounded-xl border bg-card px-4 text-card-foreground shadow-sm">
        <Field label="Category" value={categoryLabels[item.category]} />
        <Field label="Status" value={<StatusBadge status={item.status} />} />
        <Field
          label="Issuer"
          value={item.issuer || <span className="text-muted-foreground">Not entered</span>}
        />
        <Field
          label="Goal"
          value={item.goalText || <span className="text-muted-foreground">Not entered</span>}
        />
        <Field
          label="Target score"
          value={
            item.targetScore === null ? (
              <span className="text-muted-foreground">Not set</span>
            ) : (
              `${item.targetScore}`
            )
          }
        />
        {item.gradeScale === 'none' ? null : (
          <Field
            label="Target grade"
            value={
              item.targetGrade === null ? (
                <span className="text-muted-foreground">Not set</span>
              ) : (
                gradeLabel(gradeScale, item.targetGrade)
              )
            }
          />
        )}
        <Field
          label="Target exam date"
          value={
            <>
              <ExamDate item={item} />
              <StudyPaceMessage certification={item} stages={stages} />
            </>
          }
        />
        <Field label="Validity" value={validityText(item)} />
        <Field
          label="Memo"
          value={item.memo || <span className="text-muted-foreground">None</span>}
        />
      </dl>
      {scalesFailed && item.gradeScale !== 'none' ? (
        <Notice
          notice={{
            kind: 'error',
            text: 'Could not load the grade list, so the grade table cannot be shown. Higher-than-target achievements are not marked for now, but the target grade and records are unchanged.',
          }}
        />
      ) : null}
      <ExamAttempts
        key={item.id}
        certification={item}
        gradeScale={gradeScale}
        onSetStatus={changeStatus}
      />
      <StudyPlan key={`plan-${item.id}`} certification={item} onPlanChange={setStages} />
    </section>
  );
}
