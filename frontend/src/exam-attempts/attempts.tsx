import { ClipboardCheck } from 'lucide-react';
import { type MouseEvent, useEffect, useId, useState } from 'react';
import { useSearchParams } from 'react-router';

import { type Certification, preparing, type Status, statusLabels } from '../certification-data';
import { Timeline, TimelineItem } from '../components/list/timeline';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { ConfirmDialog } from '../components/ui/confirm-dialog';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '../components/ui/dialog';
import { EmptyState } from '../components/ui/empty-state';
import { Notice } from '../components/ui/notice';
import { SkeletonList } from '../components/ui/skeleton';
import { toast } from '../components/ui/sonner';
import { UnsavedChangesDialog } from '../components/unsaved-changes/unsaved-changes-dialog';
import {
  currentAttempt,
  type ExamAttempt,
  examAttemptApi,
  type ExamAttemptInput,
  expiryState,
  outcomeLabels,
  reachedTarget,
} from '../exam-attempt-data';
import { type GradeScale } from '../grade-scale-data';
import { GradeLadder } from '../grade-scales';
import { RequestError } from '../lib/api';
import { useCreateKey } from '../lib/create-key';
import { formatDate, serviceToday } from '../lib/format';
import { AddIcon, DeleteIcon, EditIcon } from '../lib/icons';
import { errorText } from '../lib/use-notice';
import { queryKeys } from '../query-keys';
import { useEditableData, useWrite } from '../use-data';
import { useLeaveGuard } from '../use-leave-guard';
import { useSectionFocus } from '../use-section-focus';
import { outcomeTone, outcomeVariant, resultText } from './attempt-data';
import { ExpiryLine } from './attempt-display';
import { AttemptForm } from './attempt-form';

type AttemptList = Awaited<ReturnType<typeof examAttemptApi.list>>;

const loadAttempts = (id: string) => examAttemptApi.list(Number(id));

/** The goal status to offer after an attempt got a new outcome, or undefined to leave the status alone (#409). */
function statusToOffer(goal: Certification, input: ExamAttemptInput, today: string) {
  if (input.outcome === 'passed') return goal.status === 'passed' ? undefined : 'passed';
  // An attempt before the exam the goal is heading for, or one still to come, does not settle the goal.
  const ahead = goal.targetExamDate !== null && goal.targetExamDate >= today;
  if (input.examDate > today || (ahead && input.examDate < (goal.targetExamDate ?? ''))) return;
  if (input.outcome === 'waiting' && preparing.includes(goal.status)) return 'taken';
  if (input.outcome === 'failed' && [...preparing, 'taken'].includes(goal.status)) return 'failed';
  return;
}

/** The section on a goal's detail page. Changing the goal's status is left to the page that owns the goal. */
export function ExamAttempts({
  certification,
  gradeScale,
  onSetStatus,
}: {
  certification: Certification;
  gradeScale: GradeScale | undefined;
  onSetStatus: (status: Status) => Promise<unknown>;
}) {
  const attemptsKey = queryKeys.attempts(certification.id);
  const { loaded, data } = useEditableData(attemptsKey, () =>
    loadAttempts(String(certification.id)),
  );
  const writes = { list: attemptsKey, invalidate: [queryKeys.latestAttempts] };
  const saveAttempt = useWrite<
    { attempt: ExamAttempt },
    { attempt: ExamAttempt | null; input: ExamAttemptInput },
    AttemptList
  >(
    async ({ attempt, input }) => {
      const saved = attempt
        ? await examAttemptApi.update(certification.id, attempt.id, input)
        : await examAttemptApi.create(
            certification.id,
            input,
            key.headersFor(`/api/certifications/${certification.id}/attempts`, input),
          );
      key.done();
      return saved;
    },
    {
      ...writes,
      applied: (list, { attempt: saved }) => ({
        ...list,
        attempts: [saved, ...list.attempts.filter((item) => item.id !== saved.id)].sort(
          (a, b) => b.examDate.localeCompare(a.examDate) || b.id - a.id,
        ),
      }),
    },
  );
  const removeAttempt = useWrite<void, ExamAttempt, AttemptList>(
    async (attempt) => {
      try {
        await examAttemptApi.remove(certification.id, attempt.id);
      } catch (error) {
        // Already gone counts as deleted; anything else keeps the dialog open with the reason.
        if (!(error instanceof RequestError && error.status === 404)) throw error;
      }
    },
    {
      ...writes,
      optimistic: (list, attempt) => ({
        ...list,
        attempts: list.attempts.filter((item) => item.id !== attempt.id),
      }),
    },
  );
  const [params, setParams] = useSearchParams();
  // The attempt stays while the dialog closes, so its title and form do not change as it fades out.
  const [editing, setEditing] = useState<{
    open: boolean;
    attempt: ExamAttempt | null;
    examDate?: string;
  }>({
    // The prompt on the Today page links here with ?record=result (#409).
    open: params.has('record'),
    attempt: null,
    examDate: certification.targetExamDate ?? '',
  });
  // Taken out of the address, so a reload or Back does not open the form again.
  useEffect(() => {
    if (params.has('record')) setParams({}, { replace: true });
  }, [params, setParams]);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const leave = useLeaveGuard(editing.open && dirty);
  const key = useCreateKey();
  // The status stays while the question closes, like the attempt above.
  const [question, setQuestion] = useState<{ open: boolean; status: Status }>({
    open: false,
    status: 'passed',
  });
  const titleId = useId();
  const focus = useSectionFocus();
  const openForm = (event: MouseEvent<HTMLElement>, attempt: ExamAttempt | null) => {
    focus.remember(event);
    setEditing({ open: true, attempt });
  };

  const save = async (attempt: ExamAttempt | null, input: ExamAttemptInput) => {
    setSaving(true);
    try {
      await saveAttempt.mutateAsync({ attempt, input });
    } finally {
      setSaving(false);
    }
    setEditing({ open: false, attempt });
    toast.success('Saved the exam attempt');
    if (input.outcome === attempt?.outcome) return;
    const status = statusToOffer(certification, input, data?.today ?? serviceToday());
    if (status) setQuestion({ open: true, status });
  };

  const remove = async (attempt: ExamAttempt) => {
    try {
      await removeAttempt.mutateAsync(attempt);
    } catch (error) {
      toast.error(errorText(error, 'Could not delete the attempt'));
      throw error;
    }
    toast.success('Deleted the exam attempt');
    focus.afterRemoval();
  };

  const addButton = (
    <Button variant="outline" onClick={(event) => openForm(event, null)}>
      <AddIcon aria-hidden />
      Add attempt
    </Button>
  );
  const attempts = data?.attempts ?? [];
  const current = currentAttempt(attempts);

  return (
    <section aria-labelledby={titleId} className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id={titleId} ref={focus.heading} tabIndex={-1} className="outline-none">
          Exam attempts
        </h2>
        {attempts.length > 0 ? addButton : null}
      </div>
      {gradeScale ? (
        <GradeLadder
          scale={gradeScale}
          target={certification.targetGrade}
          latest={current?.grade ?? null}
        />
      ) : null}
      {loaded.state === 'loading' && !data ? <SkeletonList rows={2} /> : null}
      {loaded.state === 'error' ? (
        <Notice
          notice={{ kind: 'error', text: errorText(loaded.error, 'Could not load the attempts') }}
        />
      ) : null}
      {data && attempts.length === 0 ? (
        <EmptyState
          className="break-keep"
          icon={<ClipboardCheck />}
          title="No exam attempts yet"
          description="After you take an exam, record the score and result. For certifications with a validity period, the expiry date is tracked too."
          action={addButton}
        />
      ) : null}
      {attempts.length > 0 ? (
        <Timeline aria-label="Exam attempts, newest first">
          {attempts.map((attempt) => {
            const state = expiryState(attempt, certification.validityKind);
            const result = resultText(attempt, gradeScale);
            return (
              <TimelineItem
                key={attempt.id}
                title={
                  <span className="inline-flex flex-wrap items-center gap-2">
                    {formatDate(attempt.examDate)}
                    <Badge variant={outcomeVariant[attempt.outcome]}>
                      {outcomeLabels[attempt.outcome]}
                    </Badge>
                  </span>
                }
                dateTime={attempt.examDate}
                tone={outcomeTone[attempt.outcome]}
                status={outcomeLabels[attempt.outcome]}
              >
                <div className="flex flex-col gap-2">
                  <div className="flex items-start justify-end gap-3">
                    <div className="flex shrink-0 gap-1">
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`Edit attempt on ${formatDate(attempt.examDate)}`}
                        onClick={(event) => openForm(event, attempt)}
                      >
                        <EditIcon aria-hidden />
                      </Button>
                      <ConfirmDialog
                        title="Delete this attempt?"
                        description={`This deletes the exam attempt on ${formatDate(attempt.examDate)}. This cannot be undone.`}
                        onConfirm={() => remove(attempt)}
                        trigger={
                          <Button
                            variant="ghost"
                            size="icon"
                            className="text-destructive"
                            aria-label={`Delete attempt on ${formatDate(attempt.examDate)}`}
                          >
                            <DeleteIcon aria-hidden />
                          </Button>
                        }
                      />
                    </div>
                  </div>
                  {result ? (
                    <p className="flex flex-wrap items-center gap-2 text-body">
                      {result}
                      {reachedTarget(attempt, certification, gradeScale) ? (
                        <Badge variant="success">Goal reached</Badge>
                      ) : null}
                    </p>
                  ) : null}
                  {state !== null && attempt.id !== current?.id ? (
                    <p className="text-body-sm text-muted-foreground">Newer attempt exists</p>
                  ) : null}
                  {state !== null && attempt.id === current?.id ? (
                    <ExpiryLine attempt={attempt} state={state} />
                  ) : null}
                  {attempt.memo ? (
                    <p className="text-body-sm break-keep whitespace-pre-wrap text-muted-foreground">
                      {attempt.memo}
                    </p>
                  ) : null}
                </div>
              </TimelineItem>
            );
          })}
        </Timeline>
      ) : null}
      <Dialog
        open={editing.open}
        // Closing during a save would lose its error and invite a duplicate.
        onOpenChange={(open) =>
          !saving && leave.guard(() => setEditing((current) => ({ ...current, open })))
        }
      >
        <DialogContent onCloseAutoFocus={focus.restore}>
          <DialogHeader>
            <DialogTitle>{editing.attempt ? 'Edit exam attempt' : 'Add exam attempt'}</DialogTitle>
            <DialogDescription className="break-keep">{certification.name}</DialogDescription>
          </DialogHeader>
          <AttemptForm
            certification={certification}
            gradeScale={gradeScale}
            attempt={editing.attempt}
            examDate={editing.examDate}
            onSubmit={(input) => save(editing.attempt, input)}
            onDirtyChange={setDirty}
          />
        </DialogContent>
      </Dialog>
      <UnsavedChangesDialog {...leave.dialogProps} />
      <ConfirmDialog
        open={question.open}
        onOpenChange={(open) => setQuestion((current) => ({ ...current, open }))}
        title={`Change the goal status to ${statusLabels[question.status]}?`}
        description={`This changes the status of the '${certification.name}' goal to "${statusLabels[question.status]}".`}
        confirmLabel="Change"
        cancelLabel="Keep as is"
        destructive={false}
        onConfirm={() => onSetStatus(question.status)}
        returnFocusRef={focus.heading}
      />
    </section>
  );
}
