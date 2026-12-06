import { type ExamAttempt, type ExpiryState, type Outcome } from '../exam-attempt-data';
import { gradeLabel, type GradeScale } from '../grade-scale-data';

export const outcomeVariant: Record<Outcome, 'secondary' | 'success' | 'destructive' | 'outline'> =
  {
    waiting: 'outline',
    passed: 'success',
    failed: 'destructive',
    scored: 'secondary',
  };

export const outcomeTone: Record<Outcome, 'default' | 'success' | 'destructive'> = {
  waiting: 'default',
  passed: 'success',
  failed: 'destructive',
  scored: 'default',
};

export const expiryVariant: Record<ExpiryState, 'outline' | 'success' | 'warning' | 'destructive'> =
  {
    none: 'outline',
    unknown: 'outline',
    expired: 'destructive',
    soon: 'warning',
    valid: 'success',
  };

export function resultText(attempt: ExamAttempt, scale: GradeScale | undefined) {
  const score = attempt.score === null ? '' : `${attempt.score}`;
  return [score, attempt.grade ? gradeLabel(scale, attempt.grade) : ''].filter(Boolean).join(' · ');
}

// The API takes four-digit years only; the browser stops a later date before it is sent.
export const lastDate = '9999-12-31';

export type FormState = {
  examDate: string;
  outcome: Outcome;
  score: string;
  grade: string;
  expiresOn: string;
  memo: string;
};
