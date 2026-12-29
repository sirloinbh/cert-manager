import { RequestError, requestJson } from './lib/api';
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
  /** The type of the uploaded file; null when there is none. */
  fileType: string | null;
  /** Changes with every upload; null when there is no file. */
  fileVersion: string | null;
};

export type CourseCertificateInput = Omit<
  CourseCertificate,
  'id' | 'hours' | 'fileType' | 'fileVersion'
> & {
  // A value the user typed that is not a number is sent as it is, so the server names the problem.
  hours: number | string | null;
};

export const fileTypes = ['image/png', 'image/jpeg', 'application/pdf'];
const maxFileBytes = 5 * 1024 * 1024;

/** Why a file cannot be attached, or null when it can. The server checks the same rules. */
export function fileProblem(file: Pick<File, 'type' | 'size'>) {
  if (!fileTypes.includes(file.type)) return 'The file must be a PNG, JPEG or PDF';
  if (file.size === 0) return 'The file is empty';
  return file.size > maxFileBytes ? 'The file must be 5 MB or smaller' : null;
}

const fileUrl = (id: number) => `/api/course-certificates/${id}/file`;

/** Where the browser shows the file. A replaced file has a new address, so the old one is not shown again (#400). */
export const fileViewUrl = (item: Pick<CourseCertificate, 'id' | 'fileVersion'>) =>
  `${fileUrl(item.id)}?v=${item.fileVersion}`;

/** "12 hours", or empty when the course length is not set. */
export const hoursText = (hours: number | null) => (hours === null ? '' : plural(hours, 'hour'));

/** Newest completion first, then newest record first, as the server orders them. */
export const newestFirst = (list: CourseCertificate[]) =>
  [...list].sort((a, b) => b.completedOn.localeCompare(a.completedOn) || b.id - a.id);

const base = '/api/course-certificates';

export const courseCertificateApi = {
  list: () => requestJson<{ courseCertificates: CourseCertificate[] }>(base),
  create: (input: CourseCertificateInput, headers?: Record<string, string>) =>
    requestJson<{ courseCertificate: CourseCertificate }>(base, {
      method: 'POST',
      body: input,
      ...(headers ? { headers } : {}),
    }),
  update: (id: number, input: CourseCertificateInput) =>
    requestJson<{ courseCertificate: CourseCertificate }>(`${base}/${id}`, {
      method: 'PUT',
      body: input,
    }),
  /** The file goes as it is, not as JSON or a form, with its own type. */
  async uploadFile(id: number, file: File) {
    let response: Response;
    try {
      response = await fetch(fileUrl(id), {
        method: 'PUT',
        headers: { 'content-type': file.type },
        body: file,
      });
    } catch {
      throw new RequestError('Cannot reach the server', undefined, 'network');
    }
    const data = (await response.json().catch(() => null)) as {
      error?: string;
      courseCertificate?: CourseCertificate;
    } | null;
    if (!response.ok || !data?.courseCertificate)
      throw new RequestError(data?.error || 'Could not upload the file', response.status);
    return { courseCertificate: data.courseCertificate };
  },
  removeFile: (id: number) =>
    requestJson<{ courseCertificate: CourseCertificate }>(fileUrl(id), { method: 'DELETE' }),
  remove: (id: number) => requestJson<undefined>(`${base}/${id}`, { method: 'DELETE' }),
};
