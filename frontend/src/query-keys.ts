import type { QueryKey } from '@tanstack/react-query';

import { apiKey } from './lib/query';

// One place for every query key (#278). Keys start with the API path, so invalidating a prefix also refreshes every key
// under it: `goals` covers the list, one goal, and that goal's attempts and study plan.
export const queryKeys = {
  /** Every key starts with the empty one: for a write that can change any list, such as an import (#392). */
  all: [] as QueryKey,
  goals: apiKey('/api/certifications'),
  goal: (id: string | number): QueryKey => apiKey('/api/certifications', String(id)),
  attempts: (certificationId: string | number): QueryKey =>
    apiKey('/api/certifications', String(certificationId), 'attempts'),
  plan: (certificationId: string | number): QueryKey =>
    apiKey('/api/certifications', String(certificationId), 'plan'),
  /** Today's tasks, the weekly range and the progress per goal all start with this key. */
  tasks: apiKey('/api/study-tasks'),
  todayTasks: apiKey('/api/study-tasks', 'today'),
  taskProgress: apiKey('/api/study-tasks', 'progress'),
  taskRange: (from: string, to: string): QueryKey => apiKey('/api/study-tasks', 'range', from, to),
  latestAttempts: apiKey('/api/exam-attempts', 'latest'),
  courseCertificates: apiKey('/api/course-certificates'),
  userActions: apiKey('/api/user-actions'),
  gradeScales: apiKey('/api/grade-scales'),
};
