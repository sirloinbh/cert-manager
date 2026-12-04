import { Award } from 'lucide-react';
import { type FormEvent, type ReactNode, useId, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';

import {
  asCertificationView,
  categories,
  categoryLabels,
  type Certification,
  certificationApi,
  type CertificationInput,
  type CertificationPaths,
  certificationViews,
  examCountdown,
  groupByCategory,
  inView,
  statuses,
  statusLabels,
  upcomingExams,
  usedIssuers,
  validityKinds,
  validityLabels,
  validityText,
} from './certification-data';
import { Badge } from './components/ui/badge';
import { Button } from './components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from './components/ui/card';
import { Combobox } from './components/ui/combobox';
import { ConfirmDialog } from './components/ui/confirm-dialog';
import { EmptyState } from './components/ui/empty-state';
import { Input } from './components/ui/input';
import { Label } from './components/ui/label';
import { NativeSelect } from './components/ui/native-select';
import { Notice } from './components/ui/notice';
import { PageHeader } from './components/ui/page-header';
import { SegmentedControl } from './components/ui/segmented-control';
import { SkeletonList } from './components/ui/skeleton';
import { toast } from './components/ui/sonner';
import { Spinner } from './components/ui/spinner';
import { Textarea } from './components/ui/textarea';
import { ExamAttempts } from './exam-attempts';
import { toNumber } from './form-fields';
import { gradeLabel, type GradeScale } from './grade-scale-data';
import { RequestError } from './lib/api';
import { useCreateKey } from './lib/create-key';
import { formatDate, plural } from './lib/format';
import { AddIcon, DeleteIcon, EditIcon } from './lib/icons';
import { errorText, useNotice } from './lib/use-notice';
import { cn } from './lib/utils';
import { StudyPaceMessage } from './study-pace';
import { StudyPlan } from './study-plan';
import type { StudyStage } from './study-plan-data';
import { studyPlanApi } from './study-plan-data';
import { useGradeScales } from './use-grade-scales';
import { useLoad } from './use-load';

// Screens for certification goals (#30). API calls and display rules are in certification-data.ts;
// page addresses come from app.tsx `pages`.

const loadList = () => certificationApi.list();
const loadOne = (id: string) => certificationApi.get(Number(id));

const statusVariant: Record<
  Certification['status'],
  'default' | 'secondary' | 'outline' | 'success' | 'destructive'
> = {
  planned: 'outline',
  studying: 'secondary',
  registered: 'default',
  taken: 'secondary',
  passed: 'success',
  failed: 'destructive',
};

function StatusBadge({ status }: { status: Certification['status'] }) {
  return <Badge variant={statusVariant[status]}>{statusLabels[status]}</Badge>;
}

function goalSummary(item: Certification, scales: GradeScale[]) {
  const scale = scales.find((candidate) => candidate.key === item.gradeScale);
  const grade = item.targetGrade ? `Target grade ${gradeLabel(scale, item.targetGrade)}` : '';
  return [item.issuer, item.goalText, grade].filter(Boolean).join(' · ');
}

function ExamDate({ item }: { item: Certification }) {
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

const loadProgress = () => studyPlanApi.progress();

/** Study plan progress and the target, for a goal still to earn. */
function ToEarnDetails({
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

export function CertificationList({ paths }: { paths: CertificationPaths }) {
  const loaded = useLoad('all', loadList);
  const progressLoaded = useLoad('progress', loadProgress);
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

/** Dashboard card: the nearest target exams that are still ahead. */
export function UpcomingExams({ paths }: { paths: CertificationPaths }) {
  const loaded = useLoad('all', loadList);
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

function Field({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex flex-col gap-1 border-b py-3 last:border-b-0 sm:grid sm:grid-cols-[9rem_minmax(0,1fr)] sm:gap-4">
      <dt className="text-body-sm text-muted-foreground">{label}</dt>
      <dd className="text-body break-keep whitespace-pre-wrap">{value}</dd>
    </div>
  );
}

function notFoundText(error: unknown) {
  return error instanceof RequestError && error.status === 404
    ? 'Certification goal not found. It may have been deleted already.'
    : errorText(error, 'Could not load the certification goal');
}

export function CertificationDetail({ paths }: { paths: CertificationPaths }) {
  const { id = '' } = useParams();
  const loaded = useLoad(id, loadOne);
  const { scales, failed: scalesFailed } = useGradeScales();
  const navigate = useNavigate();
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
        ) : (
          <Notice notice={{ kind: 'error', text: notFoundText(loaded.error) }} />
        )}
      </section>
    );
  }

  const item = changed?.id === loaded.data.certification.id ? changed : loaded.data.certification;
  const gradeScale = scales.find((scale) => scale.key === item.gradeScale);
  const markPassed = async () => {
    try {
      // Status only: a full PUT would overwrite edits made in another tab.
      const { certification } = await certificationApi.setStatus(item.id, 'passed');
      setChanged(certification);
      toast.success('Goal status changed to Passed');
    } catch (error) {
      // The open dialog covers the page, so the reason goes in a toast above it.
      toast.error(errorText(error, 'Could not change the goal status'));
      throw error;
    }
  };
  const remove = async () => {
    try {
      await certificationApi.remove(item.id);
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
        onMarkPassed={markPassed}
      />
      <StudyPlan key={`plan-${item.id}`} certification={item} onPlanChange={setStages} />
    </section>
  );
}

type FormState = {
  name: string;
  category: Certification['category'];
  issuer: string;
  status: Certification['status'];
  goalText: string;
  targetScore: string;
  targetExamDate: string;
  validityKind: Certification['validityKind'];
  validityMonths: string;
  memo: string;
  gradeScale: string;
  targetGrade: string;
};

const emptyForm: FormState = {
  name: '',
  category: 'english',
  issuer: '',
  status: 'planned',
  goalText: '',
  targetScore: '',
  targetExamDate: '',
  validityKind: 'unknown',
  validityMonths: '',
  memo: '',
  gradeScale: 'none',
  targetGrade: '',
};

function toForm(item: Certification): FormState {
  return {
    name: item.name,
    category: item.category,
    issuer: item.issuer,
    status: item.status,
    goalText: item.goalText,
    validityKind: item.validityKind,
    memo: item.memo,
    targetScore: item.targetScore === null ? '' : String(item.targetScore),
    targetExamDate: item.targetExamDate ?? '',
    validityMonths: item.validityMonths === null ? '' : String(item.validityMonths),
    gradeScale: item.gradeScale,
    targetGrade: item.targetGrade ?? '',
  };
}

function toInput(form: FormState): CertificationInput {
  return {
    ...form,
    targetScore: toNumber(form.targetScore),
    targetExamDate: form.targetExamDate === '' ? null : form.targetExamDate,
    validityMonths: form.validityKind === 'months' ? toNumber(form.validityMonths) : null,
    targetGrade: form.targetGrade === '' ? null : form.targetGrade,
  };
}

function FormFields({
  initial,
  submitLabel,
  cancelTo,
  onSubmit,
}: {
  initial: FormState;
  submitLabel: string;
  cancelTo: string;
  onSubmit: (input: CertificationInput) => Promise<unknown>;
}) {
  const [form, setForm] = useState(initial);
  const [pending, setPending] = useState(false);
  const notice = useNotice();
  const id = useId();
  const { scales, failed, loaded } = useGradeScales();
  const scale = scales.find((item) => item.key === form.gradeScale);
  // Issuers already used, most used first, so a repeated issuer is picked instead of typed (#219).
  // Without the list (still loading or failed) the field is plain text.
  const goals = useLoad('all', loadList);
  const issuers = goals.state === 'ok' ? usedIssuers(goals.data.certifications) : [];
  const set =
    <K extends keyof FormState>(key: K) =>
    (value: FormState[K]) =>
      setForm((current) => ({ ...current, [key]: value }));

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setPending(true);
    notice.clear();
    onSubmit(toInput(form)).catch((error: unknown) => {
      notice.error(error, 'Could not save');
      setPending(false);
    });
  };

  return (
    <form
      onSubmit={submit}
      className="flex max-w-2xl flex-col gap-5"
      aria-busy={pending || undefined}
    >
      <div className="flex flex-col gap-2">
        <Label htmlFor={`${id}-name`}>Certification name</Label>
        <Input
          id={`${id}-name`}
          required
          maxLength={200}
          value={form.name}
          onChange={(e) => set('name')(e.target.value)}
        />
      </div>
      <div className="grid gap-5 sm:grid-cols-2">
        <div className="flex flex-col gap-2">
          <Label htmlFor={`${id}-category`}>Category</Label>
          <NativeSelect
            id={`${id}-category`}
            value={form.category}
            onChange={(e) => set('category')(e.target.value as FormState['category'])}
          >
            {categories.map((value) => (
              <option key={value} value={value}>
                {categoryLabels[value]}
              </option>
            ))}
          </NativeSelect>
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor={`${id}-status`}>Status</Label>
          <NativeSelect
            id={`${id}-status`}
            value={form.status}
            onChange={(e) => set('status')(e.target.value as FormState['status'])}
          >
            {statuses.map((value) => (
              <option key={value} value={value}>
                {statusLabels[value]}
              </option>
            ))}
          </NativeSelect>
        </div>
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor={`${id}-issuer`}>Issuer</Label>
        <Combobox
          id={`${id}-issuer`}
          maxLength={200}
          value={form.issuer}
          onValueChange={set('issuer')}
          options={issuers}
          listLabel="Issuers already used"
        />
      </div>
      <div className="grid gap-5 sm:grid-cols-2">
        <div className="flex flex-col gap-2">
          <Label htmlFor={`${id}-goal`}>Goal</Label>
          <Input
            id={`${id}-goal`}
            maxLength={200}
            value={form.goalText}
            onChange={(e) => set('goalText')(e.target.value)}
          />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor={`${id}-score`}>Target score</Label>
          <Input
            id={`${id}-score`}
            type="number"
            inputMode="numeric"
            min={0}
            value={form.targetScore}
            onChange={(e) => set('targetScore')(e.target.value)}
          />
        </div>
      </div>
      <div className="grid gap-5 sm:grid-cols-2">
        <div className="flex flex-col gap-2">
          <Label htmlFor={`${id}-scale`}>Grade scale</Label>
          <NativeSelect
            id={`${id}-scale`}
            // Until the list arrives the saved choice stays as it is, so saving cannot change it.
            disabled={scales.length === 0}
            aria-describedby={`${id}-scale-hint`}
            value={form.gradeScale}
            onChange={(e) =>
              setForm((current) => ({ ...current, gradeScale: e.target.value, targetGrade: '' }))
            }
          >
            <option value="none">Not used</option>
            {scales.map((item) => (
              <option key={item.key} value={item.key}>
                {item.label}
              </option>
            ))}
            {scales.length === 0 && form.gradeScale !== 'none' ? (
              <option value={form.gradeScale}>Saved grade scale</option>
            ) : null}
          </NativeSelect>
          <p id={`${id}-scale-hint`} className="text-caption break-keep text-muted-foreground">
            {failed
              ? 'Could not load the grade list, so you cannot choose one now. The value already chosen is saved as it is.'
              : !loaded
                ? 'Loading the grade list.'
                : scales.length === 0
                  ? 'No grade scales are available.'
                  : (scale?.note ??
                    'Choose one if the certification has scores, levels, or steps.')}
          </p>
        </div>
        {scale ? (
          <div className="flex flex-col gap-2">
            <Label htmlFor={`${id}-target-grade`}>Target grade</Label>
            <NativeSelect
              id={`${id}-target-grade`}
              value={form.targetGrade}
              onChange={(e) => set('targetGrade')(e.target.value)}
            >
              <option value="">Not set</option>
              {[...scale.levels].reverse().map((level) => (
                <option key={level.value} value={level.value}>
                  {level.label}
                </option>
              ))}
            </NativeSelect>
          </div>
        ) : null}
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor={`${id}-date`}>Target exam date</Label>
        <Input
          id={`${id}-date`}
          type="date"
          className="sm:max-w-60"
          value={form.targetExamDate}
          onChange={(e) => set('targetExamDate')(e.target.value)}
        />
      </div>
      <div className="grid gap-5 sm:grid-cols-2">
        <div className="flex flex-col gap-2">
          <Label htmlFor={`${id}-validity`}>Validity</Label>
          <NativeSelect
            id={`${id}-validity`}
            value={form.validityKind}
            onChange={(e) => set('validityKind')(e.target.value as FormState['validityKind'])}
          >
            {validityKinds.map((value) => (
              <option key={value} value={value}>
                {validityLabels[value]}
              </option>
            ))}
          </NativeSelect>
        </div>
        {form.validityKind === 'months' ? (
          <div className="flex flex-col gap-2">
            <Label htmlFor={`${id}-months`}>Validity months</Label>
            <Input
              id={`${id}-months`}
              type="number"
              inputMode="numeric"
              min={1}
              required
              value={form.validityMonths}
              onChange={(e) => set('validityMonths')(e.target.value)}
            />
          </div>
        ) : null}
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor={`${id}-memo`}>Memo</Label>
        <Textarea
          id={`${id}-memo`}
          rows={4}
          className="min-h-24"
          value={form.memo}
          onChange={(e) => set('memo')(e.target.value)}
        />
      </div>
      <Notice notice={notice.notice} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={pending} aria-busy={pending || undefined}>
          {pending ? <Spinner size="sm" label="Saving" /> : null}
          {submitLabel}
        </Button>
        <Button asChild variant="outline">
          <Link to={cancelTo}>Cancel</Link>
        </Button>
      </div>
    </form>
  );
}

export function NewCertification({ paths }: { paths: CertificationPaths }) {
  const navigate = useNavigate();
  const key = useCreateKey();
  const create = async (input: CertificationInput) => {
    const { certification } = await certificationApi.create(
      input,
      key.headersFor('/api/certifications', input),
    );
    key.done();
    toast.success(`Added the '${certification.name}' goal`);
    void navigate(paths.detail(certification.id));
  };
  return (
    <section aria-labelledby="page-title" className="flex flex-col gap-6">
      <PageHeader backTo={{ to: paths.list, label: 'Certification list' }} title="Add goal" />
      <FormFields initial={emptyForm} submitLabel="Add" cancelTo={paths.list} onSubmit={create} />
    </section>
  );
}

export function EditCertification({ paths }: { paths: CertificationPaths }) {
  const { id = '' } = useParams();
  const loaded = useLoad(id, loadOne);
  const navigate = useNavigate();
  const update = async (input: CertificationInput) => {
    const { certification } = await certificationApi.update(Number(id), input);
    toast.success('Saved');
    void navigate(paths.detail(certification.id));
  };
  return (
    <section aria-labelledby="page-title" className="flex flex-col gap-6">
      <PageHeader
        backTo={{
          to: loaded.state === 'ok' ? paths.detail(loaded.data.certification.id) : paths.list,
          label: loaded.state === 'ok' ? loaded.data.certification.name : 'Certification list',
        }}
        title="Edit goal"
      />
      {loaded.state === 'loading' ? <SkeletonList rows={4} /> : null}
      {loaded.state === 'error' ? (
        <Notice notice={{ kind: 'error', text: notFoundText(loaded.error) }} />
      ) : null}
      {loaded.state === 'ok' ? (
        <FormFields
          initial={toForm(loaded.data.certification)}
          submitLabel="Save"
          cancelTo={paths.detail(loaded.data.certification.id)}
          onSubmit={update}
        />
      ) : null}
    </section>
  );
}
