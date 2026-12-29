import { requestJson } from './lib/api';

// Things the user must do outside the app (#60): API calls and display rules. The screen is in user-actions.tsx.

export type UserAction = {
  id: number;
  title: string;
  note: string;
  linkUrl: string;
  /** The alert appears from this day on. */
  remindFrom: string;
  dueDate: string | null;
  /** Days from today (Asia/Seoul) to the deadline; negative once it has passed. */
  daysUntilDue: number | null;
  completedAt: string | null;
};

export type UserActionInput = Pick<
  UserAction,
  'title' | 'note' | 'linkUrl' | 'remindFrom' | 'dueDate'
>;

type Answer = { action: UserAction };

/** The tasks to alert about today, and those whose reminder day is still to come, the nearest one first (#411). */
export function splitByReminder(actions: UserAction[], today: string) {
  return {
    due: actions.filter((action) => action.remindFrom <= today),
    later: actions
      .filter((action) => action.remindFrom > today)
      .sort((a, b) => a.remindFrom.localeCompare(b.remindFrom)),
  };
}

/** The count on the bell. Large counts stay short so the badge keeps its shape. */
export const alertCount = (count: number) => (count > 99 ? '99+' : String(count));

export const userActionApi = {
  list: () => requestJson<{ today: string; actions: UserAction[] }>('/api/user-actions'),
  create: (body: UserActionInput, headers: Record<string, string>) =>
    requestJson<Answer>('/api/user-actions', { method: 'POST', body, headers }),
  update: (id: number, body: UserActionInput) =>
    requestJson<Answer>(`/api/user-actions/${id}`, { method: 'PUT', body }),
  setCompleted: (id: number, completed: boolean) =>
    requestJson<Answer>(`/api/user-actions/${id}/completion`, {
      method: 'PUT',
      body: { completed },
    }),
  remove: (id: number) => requestJson(`/api/user-actions/${id}`, { method: 'DELETE' }),
};
