import { ListChecks } from 'lucide-react';
import { type MouseEvent, useEffect, useId, useState } from 'react';

import { type Certification, examCountdown } from '../certification-data';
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
import { RequestError } from '../lib/api';
import { useCreateKey } from '../lib/create-key';
import { plural } from '../lib/format';
import { AddIcon, DeleteIcon, EditIcon } from '../lib/icons';
import { errorText } from '../lib/use-notice';
import { queryKeys } from '../query-keys';
import {
  periodText,
  type StudyPlan as Plan,
  studyPlanApi,
  type StudyStage,
  type StudyTask,
  withChoices,
} from '../study-plan-data';
import { useEditableData, useWrite } from '../use-data';
import { useSectionFocus } from '../use-section-focus';
import { ItemForm, ProgressLine } from './item-form';
import {
  dialogTitle,
  stageFields,
  Target,
  taskFields,
  withNewTask,
  withoutStage,
  withoutTask,
  withStage,
  withTask,
} from './plan-edits';
import { TaskRow } from './task-row';

type PlanChange = (plan: Plan) => Plan;

const loadPlan = (id: string) => studyPlanApi.plan(Number(id));

/** The section on a goal's detail page. */
export function StudyPlan({
  certification,
  onPlanChange,
}: {
  certification: Certification;
  /** Called with the plan as shown, each time it changes, so the page can show the study pace (#212). */
  onPlanChange?: (stages: StudyStage[] | undefined) => void;
}) {
  const planKey = queryKeys.plan(certification.id);
  const { loaded, data } = useEditableData(planKey, () => loadPlan(String(certification.id)));
  // Each write patches the cached plan and then refreshes it and today's tasks (#327).
  const writes = { list: planKey, invalidate: [queryKeys.tasks] };
  const saveItem = useWrite<PlanChange, () => Promise<PlanChange>, Plan>((request) => request(), {
    ...writes,
    applied: (plan, change) => change(plan),
  });
  const removeItem = useWrite<void, { request: () => Promise<unknown>; change: PlanChange }, Plan>(
    async ({ request }) => {
      try {
        await request();
      } catch (error) {
        // Already gone counts as deleted; anything else keeps the dialog open with the reason.
        if (!(error instanceof RequestError && error.status === 404)) throw error;
      }
    },
    { ...writes, optimistic: (plan, { change }) => change(plan) },
  );
  const complete = useWrite<{ task: StudyTask }, { task: StudyTask; completed: boolean }, Plan>(
    ({ task, completed }) => studyPlanApi.setCompleted(task.id, completed),
    {
      ...writes,
      applied: (plan, saved) => withTask(saved.task)(plan),
    },
  );
  const shownStages = data?.stages;
  useEffect(() => onPlanChange?.(shownStages), [onPlanChange, shownStages]);
  // The target stays while the dialog closes, so its title and form do not change as it fades out.
  const [editing, setEditing] = useState<{ open: boolean; target: Target }>({
    open: false,
    target: { kind: 'stage', stage: null },
  });
  const [saving, setSaving] = useState(false);
  // What was chosen for tasks still being saved. A click before the answer arrives is ignored.
  const [checking, setChecking] = useState<Record<number, boolean>>({});
  const focus = useSectionFocus();
  const titleId = useId();

  const open = (event: MouseEvent<HTMLElement>, target: Target) => {
    focus.remember(event);
    setEditing({ open: true, target });
  };

  const key = useCreateKey();
  const save = async (text: string, dates: Record<string, string | null>) => {
    const { target } = editing;
    setSaving(true);
    try {
      if (target.kind === 'stage') {
        const input = {
          title: text,
          startDate: dates['startDate'] ?? null,
          endDate: dates['endDate'] ?? null,
        };
        await saveItem.mutateAsync(async () => {
          const { stage } = target.stage
            ? await studyPlanApi.updateStage(target.stage.id, input)
            : await studyPlanApi.createStage(
                certification.id,
                input,
                key.headersFor(`/api/certifications/${certification.id}/stages`, input),
              );
          key.done();
          return withStage(stage);
        });
      } else {
        const input = { title: text, dueDate: dates['dueDate'] ?? null };
        await saveItem.mutateAsync(async () => {
          const { task } = target.task
            ? await studyPlanApi.updateTask(target.task.id, input)
            : await studyPlanApi.createTask(
                target.stage.id,
                input,
                key.headersFor(`/api/study-stages/${target.stage.id}/tasks`, input),
              );
          key.done();
          return target.task ? withTask(task) : withNewTask(task);
        });
      }
    } finally {
      setSaving(false);
    }
    setEditing((current) => ({ ...current, open: false }));
    toast.success('Saved');
  };

  const remove = async (request: () => Promise<unknown>, change: PlanChange, done: string) => {
    try {
      await removeItem.mutateAsync({ request, change });
    } catch (error) {
      toast.error(errorText(error, 'Could not delete'));
      throw error;
    }
    toast.success(done);
    focus.afterRemoval();
  };

  const setCompleted = async (task: StudyTask, completed: boolean) => {
    if (checking[task.id] !== undefined) return;
    setChecking((current) => ({ ...current, [task.id]: completed }));
    try {
      await complete.mutateAsync({ task, completed });
    } catch (error) {
      // The check goes back to what it was.
      toast.error(errorText(error, 'Could not save the task'));
    } finally {
      setChecking(({ [task.id]: _done, ...rest }) => rest);
    }
  };

  // A check shows at once from `checking`, and goes back by itself when the save fails.
  const stages = withChoices(data?.stages ?? [], checking);
  const allTasks = stages.flatMap((stage) => stage.tasks);
  const { target } = editing;
  const addStage = (
    <Button variant="outline" onClick={(event) => open(event, { kind: 'stage', stage: null })}>
      <AddIcon aria-hidden />
      Add stage
    </Button>
  );

  return (
    <section aria-labelledby={titleId} className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id={titleId} ref={focus.heading} tabIndex={-1} className="outline-none">
          Study plan
        </h2>
        {stages.length > 0 ? addStage : null}
      </div>
      {loaded.state === 'loading' && !data ? <SkeletonList rows={2} /> : null}
      {loaded.state === 'error' ? (
        <Notice
          notice={{ kind: 'error', text: errorText(loaded.error, 'Could not load the plan') }}
        />
      ) : null}
      {data && stages.length === 0 ? (
        <EmptyState
          className="break-keep"
          icon={<ListChecks />}
          title="No study plan yet"
          description="Split the plan into stages such as weeks or subjects and add tasks to see your progress."
          action={addStage}
        />
      ) : null}
      {stages.length > 0 ? (
        <div className="flex flex-col gap-2">
          <ProgressLine label="Overall progress" tasks={allTasks} />
          {certification.targetExamDate !== null ? (
            <p className="text-body-sm text-muted-foreground">
              Until the target exam date: {examCountdown(certification.daysUntilExam)}
            </p>
          ) : null}
        </div>
      ) : null}
      {stages.length > 0 ? (
        <ul className="flex flex-col gap-3">
          {stages.map((stage) => (
            <li
              key={stage.id}
              className="flex flex-col gap-3 rounded-xl border bg-card p-4 text-card-foreground shadow-sm"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 flex-col gap-1">
                  <h3 className="text-body font-semibold wrap-anywhere break-keep">
                    {stage.title}
                  </h3>
                  {periodText(stage) ? (
                    <p className="text-caption text-muted-foreground">{periodText(stage)}</p>
                  ) : null}
                </div>
                <div className="flex shrink-0 gap-1">
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Edit stage ${stage.title}`}
                    onClick={(event) => open(event, { kind: 'stage', stage })}
                  >
                    <EditIcon aria-hidden />
                  </Button>
                  <ConfirmDialog
                    title="Delete this stage?"
                    description={
                      <span className="wrap-anywhere break-keep">
                        {`This deletes the '${stage.title}' stage and its ${plural(stage.tasks.length, 'task')}. This cannot be undone.`}
                      </span>
                    }
                    onConfirm={() =>
                      remove(
                        () => studyPlanApi.removeStage(stage.id),
                        withoutStage(stage.id),
                        'Deleted the stage',
                      )
                    }
                    trigger={
                      <Button
                        variant="ghost"
                        size="icon"
                        className="text-destructive"
                        aria-label={`Delete stage ${stage.title}`}
                      >
                        <DeleteIcon aria-hidden />
                      </Button>
                    }
                  />
                </div>
              </div>
              <ProgressLine label={`${stage.title} progress`} tasks={stage.tasks} />
              {stage.tasks.length > 0 ? (
                <ul className="flex flex-col divide-y">
                  {stage.tasks.map((task) => (
                    <TaskRow
                      key={task.id}
                      task={task}
                      busy={checking[task.id] !== undefined}
                      onCheck={(completed) => void setCompleted(task, completed)}
                      onEdit={(event) => open(event, { kind: 'task', stage, task })}
                      onRemove={() =>
                        remove(
                          () => studyPlanApi.removeTask(task.id),
                          withoutTask(task.id),
                          'Deleted the task',
                        )
                      }
                    />
                  ))}
                </ul>
              ) : null}
              <Button
                variant="outline"
                size="sm"
                className="w-fit"
                aria-label={`Add a task to ${stage.title}`}
                onClick={(event) => open(event, { kind: 'task', stage, task: null })}
              >
                <AddIcon aria-hidden />
                Add task
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
      <Dialog
        open={editing.open}
        // Closing during a save would lose its error and invite a duplicate.
        onOpenChange={(next) => !saving && setEditing((current) => ({ ...current, open: next }))}
      >
        <DialogContent onCloseAutoFocus={focus.restore}>
          <DialogHeader>
            <DialogTitle>{dialogTitle(target)}</DialogTitle>
            <DialogDescription className="wrap-anywhere break-keep">
              {target.kind === 'task' ? target.stage.title : certification.name}
            </DialogDescription>
          </DialogHeader>
          {target.kind === 'stage' ? (
            <ItemForm
              titleLabel="Stage name"
              title={target.stage?.title ?? ''}
              fields={stageFields}
              dates={{
                startDate: target.stage?.startDate ?? null,
                endDate: target.stage?.endDate ?? null,
              }}
              onSubmit={save}
            />
          ) : (
            <ItemForm
              titleLabel="Task"
              title={target.task?.title ?? ''}
              fields={taskFields}
              dates={{ dueDate: target.task?.dueDate ?? null }}
              onSubmit={save}
            />
          )}
        </DialogContent>
      </Dialog>
    </section>
  );
}
