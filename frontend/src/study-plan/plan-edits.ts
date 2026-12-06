import { type StudyPlan as Plan, type StudyStage, type StudyTask } from '../study-plan-data';

export type DateField = { key: string; label: string };

export type Target =
  | { kind: 'stage'; stage: StudyStage | null }
  | { kind: 'task'; stage: StudyStage; task: StudyTask | null };

export const stageFields: DateField[] = [
  { key: 'startDate', label: 'Start date' },
  { key: 'endDate', label: 'End date' },
];
export const taskFields: DateField[] = [{ key: 'dueDate', label: 'Due date' }];

export const withoutTask = (id: number) => (plan: Plan) => ({
  ...plan,
  stages: plan.stages.map((stage) => ({
    ...stage,
    tasks: stage.tasks.filter((task) => task.id !== id),
  })),
});
export const withoutStage = (id: number) => (plan: Plan) => ({
  ...plan,
  stages: plan.stages.filter((stage) => stage.id !== id),
});
export const withStage = (saved: Omit<StudyStage, 'tasks'>) => (plan: Plan) => ({
  ...plan,
  stages: plan.stages.some((stage) => stage.id === saved.id)
    ? plan.stages.map((stage) => (stage.id === saved.id ? { ...stage, ...saved } : stage))
    : [...plan.stages, { ...saved, tasks: [] }],
});
export const withNewTask = (saved: StudyTask) => (plan: Plan) => ({
  ...plan,
  stages: plan.stages.map((stage) =>
    stage.id === saved.stageId ? { ...stage, tasks: [...stage.tasks, saved] } : stage,
  ),
});
/** A stage's tasks in the given id order (#289); ids that are not in the list keep their place at the end. */
export const withTaskOrder = (stageId: number, ids: number[]) => (plan: Plan) => ({
  ...plan,
  stages: plan.stages.map((stage) => {
    if (stage.id !== stageId) return stage;
    const rank = (id: number) => {
      const place = ids.indexOf(id);
      return place < 0 ? ids.length : place;
    };
    return { ...stage, tasks: [...stage.tasks].sort((a, b) => rank(a.id) - rank(b.id)) };
  }),
});
export const withTask = (saved: StudyTask) => (plan: Plan) => ({
  ...plan,
  stages: plan.stages.map((stage) => ({
    ...stage,
    tasks: stage.tasks.map((task) => (task.id === saved.id ? saved : task)),
  })),
});

export function dialogTitle(target: Target) {
  if (target.kind === 'stage') return target.stage ? 'Edit stage' : 'Add stage';
  return target.task ? 'Edit task' : 'Add task';
}
