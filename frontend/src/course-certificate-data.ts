import { requestJson } from './lib/api';
import { plural } from './lib/format';

// Online course completion certificates (#237): API calls and display rules. The page is in course-certificates.tsx.

export type CourseCertificate = {
  id: number;
  title: string;
  provider: string;
  courseUrl: string;
  credentialUrl: string;
  completedOn: string;
  hours: number | null;
  memo: string;
};

export type CourseCertificateInput = Omit<CourseCertificate, 'id' | 'hours'> & {
  // A value the user typed that is not a number is sent as it is, so the server names the problem.
  hours: number | string | null;
};

/** "12 hours", or empty when the course length is not set. */
export const hoursText = (hours: number | null) => (hours === null ? '' : plural(hours, 'hour'));

/** Newest completion first, then newest record first, as the server orders them. */
export const newestFirst = (list: CourseCertificate[]) =>
  [...list].sort((a, b) => b.completedOn.localeCompare(a.completedOn) || b.id - a.id);

const base = '/api/course-certificates';

export const courseCertificateApi = {
  list: () => requestJson<{ courseCertificates: CourseCertificate[] }>(base),
  create: (input: CourseCertificateInput) =>
    requestJson<{ courseCertificate: CourseCertificate }>(base, { method: 'POST', body: input }),
  update: (id: number, input: CourseCertificateInput) =>
    requestJson<{ courseCertificate: CourseCertificate }>(`${base}/${id}`, {
      method: 'PUT',
      body: input,
    }),
  remove: (id: number) => requestJson<undefined>(`${base}/${id}`, { method: 'DELETE' }),
};
