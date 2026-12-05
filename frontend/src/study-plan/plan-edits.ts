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
