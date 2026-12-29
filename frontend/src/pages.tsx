import { lazyPage } from './lib/lazy-page';

// #279: each page is its own chunk; the start page stays in the entry bundle. The app preloads the rest when the browser is idle.
export const CertificationDetail = lazyPage(() =>
  import('./certifications/detail').then((m) => m.CertificationDetail),
);
export const CertificationList = lazyPage(() =>
  import('./certifications/list').then((m) => m.CertificationList),
);
export const EditCertification = lazyPage(() =>
  import('./certifications/form-pages').then((m) => m.EditCertification),
);
export const NewCertification = lazyPage(() =>
  import('./certifications/form-pages').then((m) => m.NewCertification),
);
export const UpcomingExams = lazyPage(() =>
  import('./certifications/upcoming').then((m) => m.UpcomingExams),
);
export const CourseCertificates = lazyPage(() =>
  import('./course-certificates').then((m) => m.CourseCertificates),
);
export const DataExport = lazyPage(() => import('./data-transfer').then((m) => m.DataExport));
export const DataImport = lazyPage(() => import('./data-transfer').then((m) => m.DataImport));
export const ExpiringCertifications = lazyPage(() =>
  import('./exam-attempts/expiring').then((m) => m.ExpiringCertifications),
);
export const LevelPage = lazyPage(() => import('./level/level-page').then((m) => m.LevelPage));
export const PlanProgress = lazyPage(() => import('./plan-weeks').then((m) => m.PlanProgress));
export const Week = lazyPage(() => import('./plan-weeks').then((m) => m.Week));
export const Weeks = lazyPage(() => import('./plan-weeks').then((m) => m.Weeks));
// Not a page, but loaded the same way: the bell is in the entry bundle and its form is rarely opened (#411).
export const UserActionDialog = lazyPage(() =>
  import('./user-action-form').then((m) => m.UserActionDialog),
);

const all = [
  CertificationDetail,
  CertificationList,
  EditCertification,
  NewCertification,
  UpcomingExams,
  CourseCertificates,
  DataExport,
  DataImport,
  ExpiringCertifications,
  LevelPage,
  PlanProgress,
  UserActionDialog,
  Week,
  Weeks,
];

/** Loads every page chunk; a failure is ignored here because the page itself retries when it is opened. */
export const preloadPages = () => Promise.allSettled(all.map((page) => page.preload()));
