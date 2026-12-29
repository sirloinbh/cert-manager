import { requestJson } from './lib/api';
import { plural } from './lib/format';

// Certification goals (#30): API calls and display rules. The screens are in certifications.tsx.

export const categories = ['english', 'dev', 'life'] as const;
export const statuses = ['planned', 'studying', 'registered', 'taken', 'passed', 'failed'] as const;
export const validityKinds = ['months', 'none', 'unknown'] as const;

/** Page addresses for the goal screens; the routes themselves live in app.tsx `pages`. */
export type CertificationPaths = {
  list: string;
  create: string;
  detail: (id: number) => string;
  edit: (id: number) => string;
};

export type Category = (typeof categories)[number];
export type Status = (typeof statuses)[number];
export type ValidityKind = (typeof validityKinds)[number];

export type Certification = {
  id: number;
  name: string;
  category: Category;
  issuer: string;
  status: Status;
  goalText: string;
  targetScore: number | null;
  targetExamDate: string | null;
  /** Days from today (Asia/Seoul) to the target exam date; negative once it has passed. */
  daysUntilExam: number | null;
  validityKind: ValidityKind;
  validityMonths: number | null;
  memo: string;
  /** 'none' or a key from the server's list of grade scales. */
  gradeScale: string;
  targetGrade: string | null;
};

export type CertificationInput = Omit<
  Certification,
  'id' | 'daysUntilExam' | 'targetScore' | 'validityMonths'
> & {
  // A value the user typed that is not a number is sent as it is, so the server names the problem.
  targetScore: number | string | null;
  validityMonths: number | string | null;
};

export const categoryLabels: Record<Category, string> = {
  english: 'English',
  dev: 'Development',
  life: 'Life',
};

export const statusLabels: Record<Status, string> = {
  planned: 'Planned',
  studying: 'Studying',
  registered: 'Registered',
  taken: 'Taken',
  passed: 'Passed',
  failed: 'Failed',
};

export const validityLabels: Record<ValidityKind, string> = {
  months: 'Enter months',
  none: 'No expiry',
  unknown: 'Unknown',
};

export function examCountdown(days: number | null) {
  if (days === null) return 'Exam date not set';
  if (days === 0) return 'Exam today';
  return days > 0 ? `${plural(days, 'day')} left` : `${plural(-days, 'day')} ago`;
}

/** Days left until a last day, such as an expiry or a due date. */
export function deadlineCountdown(days: number) {
  if (days === 0) return 'Due today';
  return days > 0 ? `${plural(days, 'day')} left` : `${plural(-days, 'day')} overdue`;
}

export function validityText(
  certification: Pick<Certification, 'validityKind' | 'validityMonths'>,
) {
  if (certification.validityKind === 'months' && certification.validityMonths !== null)
    return plural(certification.validityMonths, 'month');
  return certification.validityKind === 'none' ? 'No expiry' : 'Unknown';
}

/** Categories in menu order with their goals, keeping the server's date order; empty categories are left out. */
export function groupByCategory(list: Certification[]) {
  return categories
    .map((category) => ({ category, items: list.filter((item) => item.category === category) }))
    .filter((group) => group.items.length > 0);
}

// Goals still heading for the exam; taken, passed and failed ones have had theirs.
export const preparing: readonly Status[] = ['planned', 'studying', 'registered'];

export const certificationViews = [
  { value: 'to-earn', label: 'To earn' },
  { value: 'earned', label: 'Earned' },
] as const;
export type CertificationView = (typeof certificationViews)[number]['value'];

/** The list view a `?view=` value asks for; anything else is To earn. */
export const asCertificationView = (value: string | null): CertificationView =>
  value === 'earned' ? 'earned' : 'to-earn';

/** The goals a view shows: Earned is `passed` alone, To earn is every other status. Order is kept. */
export function inView(list: Certification[], view: CertificationView) {
  return list.filter((item) => (item.status === 'passed') === (view === 'earned'));
}

/** The issuers already used, most used first (ties in alphabetical order); blank issuers are left out. */
export function usedIssuers(list: Pick<Certification, 'issuer'>[]) {
  const counts = new Map<string, number>();
  for (const { issuer } of list) {
    const name = issuer.trim();
    if (name) counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([name]) => name);
}

/** The nearest exams from today on, for the dashboard card. */
export function upcomingExams(list: Certification[], limit = 3) {
  return list
    .filter(
      (item) =>
        preparing.includes(item.status) && item.daysUntilExam !== null && item.daysUntilExam >= 0,
    )
    .sort((a, b) => (a.daysUntilExam ?? 0) - (b.daysUntilExam ?? 0) || a.id - b.id)
    .slice(0, limit);
}

/** Goals still being prepared for although their exam date has passed, the longest ago first (#409). */
export const pastExams = (list: Certification[]) =>
  list
    .filter(
      (item): item is Certification & { targetExamDate: string } =>
        preparing.includes(item.status) &&
        item.targetExamDate !== null &&
        item.daysUntilExam !== null &&
        item.daysUntilExam < 0,
    )
    .sort((a, b) => a.targetExamDate.localeCompare(b.targetExamDate) || a.id - b.id);

const base = '/api/certifications';

export const certificationApi = {
  list: () => requestJson<{ today: string; certifications: Certification[] }>(base),
  get: (id: number) =>
    requestJson<{ today: string; certification: Certification }>(`${base}/${id}`),
  create: (input: CertificationInput, headers?: Record<string, string>) =>
    requestJson<{ certification: Certification }>(base, {
      method: 'POST',
      body: input,
      ...(headers ? { headers } : {}),
    }),
  update: (id: number, input: CertificationInput) =>
    requestJson<{ certification: Certification }>(`${base}/${id}`, { method: 'PUT', body: input }),
  /** Changes the status alone, so edits made elsewhere to other fields are kept. */
  setStatus: (id: number, status: Status) =>
    requestJson<{ certification: Certification }>(`${base}/${id}/status`, {
      method: 'PATCH',
      body: { status },
    }),
  remove: (id: number) => requestJson<undefined>(`${base}/${id}`, { method: 'DELETE' }),
};
