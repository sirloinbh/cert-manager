import { type Certification, certificationApi } from '../certification-data';
import { gradeLabel, type GradeScale } from '../grade-scale-data';
import { RequestError } from '../lib/api';
import { errorText } from '../lib/use-notice';
import { studyPlanApi } from '../study-plan-data';

// Screens for certification goals (#30). API calls and display rules are in certification-data.ts;
// page addresses come from app.tsx `pages`.

export const loadList = () => certificationApi.list();
export const loadOne = (id: string) => certificationApi.get(Number(id));

export const statusVariant: Record<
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

export function goalSummary(item: Certification, scales: GradeScale[]) {
  const scale = scales.find((candidate) => candidate.key === item.gradeScale);
  const grade = item.targetGrade ? `Target grade ${gradeLabel(scale, item.targetGrade)}` : '';
  return [item.issuer, item.goalText, grade].filter(Boolean).join(' · ');
}

export const loadProgress = () => studyPlanApi.progress();

export const isNotFound = (error: unknown) => error instanceof RequestError && error.status === 404;

export function notFoundText(error: unknown) {
  return isNotFound(error)
    ? 'Certification goal not found. It may have been deleted already.'
    : errorText(error, 'Could not load the certification goal');
}
