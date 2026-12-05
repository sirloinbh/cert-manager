import { type Certification, type CertificationInput } from '../certification-data';
import { toNumber } from '../form-fields';

export type FormState = {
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

export const emptyForm: FormState = {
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

export function toForm(item: Certification): FormState {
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

export function toInput(form: FormState): CertificationInput {
  return {
    ...form,
    targetScore: toNumber(form.targetScore),
    targetExamDate: form.targetExamDate === '' ? null : form.targetExamDate,
    validityMonths: form.validityKind === 'months' ? toNumber(form.validityMonths) : null,
    targetGrade: form.targetGrade === '' ? null : form.targetGrade,
  };
}
