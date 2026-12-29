import './back-guard';

import { QueryClientProvider } from '@tanstack/react-query';
import { Award, GraduationCap, ListTodo, Milestone } from 'lucide-react';
import { type ReactNode, Suspense, useEffect, useState } from 'react';
import {
  BrowserRouter,
  generatePath,
  Navigate,
  Route,
  Routes,
  useSearchParams,
} from 'react-router';

import type { CertificationPaths } from './certification-data';
import { BottomTabBar } from './components/bottom-tab-bar/bottom-tab-bar';
import { AppShell, type NavItem } from './components/layout/app-shell';
import { OfflineBanner } from './components/offline-banner/offline-banner';
import { EmptyState } from './components/ui/empty-state';
import { SegmentedControl } from './components/ui/segmented-control';
import { Skeleton } from './components/ui/skeleton';
import { Toaster } from './components/ui/sonner';
import { DashboardKpis } from './dashboard-kpis';
import { ExamResults } from './exam-attempts/exam-results';
import { FirstRunGuide } from './first-run-guide';
import { type Health, healthText } from './health';
import { serviceToday } from './lib/format';
import { DashboardIcon, SettingsIcon } from './lib/icons';
import { createQueryClient } from './lib/query';
import {
  CertificationDetail,
  CertificationList,
  CourseCertificates,
  DataExport,
  DataImport,
  EditCertification,
  ExpiringCertifications,
  LevelPage,
  NewCertification,
  PlanProgress,
  preloadPages,
  UpcomingExams,
  Week,
  Weeks,
} from './pages';
import { RouteChange } from './route-change';
import { searchContent } from './search-content';
import { AccountActions, SignInGate } from './sign-in';
import { TodayTasks } from './study-plan/today-tasks';
import { UserActionAlerts } from './user-actions';

const appName = 'Cert Manager';

// Every page URL lives here (central docs/directory-rules.md, docs/design/scope-and-data-model.md section 3).
const pages = {
  today: '/',
  dashboard: '/dashboard',
  certifications: '/certifications',
  newCertification: '/certifications/new',
  certification: '/certifications/:id',
  editCertification: '/certifications/:id/edit',
  courseCertificates: '/course-certificates',
  level: '/level',
  settings: '/settings',
} as const;

const certificationPaths: CertificationPaths = {
  list: pages.certifications,
  create: pages.newCertification,
  detail: (id) => generatePath(pages.certification, { id: String(id) }),
  edit: (id) => generatePath(pages.editCertification, { id: String(id) }),
};

// Main menu (LNB) items, in display order.
// The phone shows the first group as bottom tabs and the second behind the More tab (#286); the sidebar lists both.
const primaryNav: NavItem[] = [
  { to: pages.today, label: 'Today', icon: ListTodo },
  { to: pages.certifications, label: 'Certifications', icon: Award },
  { to: pages.dashboard, label: 'Dashboard', icon: DashboardIcon },
];
const moreNav: NavItem[] = [
  { to: pages.courseCertificates, label: 'Course certificates', icon: GraduationCap },
  { to: pages.level, label: 'Level', icon: Milestone },
  { to: pages.settings, label: 'Settings', icon: SettingsIcon },
];
// Sidebar order stays as before: Course certificates sits between Certifications and Dashboard.
const nav: NavItem[] = [
  { to: pages.today, label: 'Today', icon: ListTodo },
  { to: pages.certifications, label: 'Certifications', icon: Award },
  ...moreNav.slice(0, 1),
  ...primaryNav.slice(2),
  ...moreNav.slice(1),
];

// The browser tab's name per page (#403). The first match counts, so 'new' comes before ':id'.
const pageTitles = [
  ...nav.map(({ to, label }) => [to, label] as const),
  [pages.newCertification, 'Add goal'],
  [pages.editCertification, 'Edit goal'],
  [pages.certification, 'Certification goal'],
] as const;

const dashboardViews = [
  { value: 'summary', label: 'Summary' },
  { value: 'week', label: 'Week' },
  { value: '12weeks', label: '12 weeks' },
] as const;
type DashboardView = (typeof dashboardViews)[number]['value'];

/** #244 The Dashboard: the summary, the Week view and the 12 weeks view behind one choice (?view=). */
function DashboardViews({ today }: { today: string }) {
  const [params, setParams] = useSearchParams();
  const asked = params.get('view');
  const view: DashboardView = dashboardViews.some((v) => v.value === asked)
    ? (asked as DashboardView)
    : 'summary';
  return (
    <div className="flex flex-col gap-4">
      <SegmentedControl
        label="Dashboard view"
        options={dashboardViews}
        value={view}
        onValueChange={(next) =>
          setParams(next === 'summary' ? {} : { view: next }, { replace: true })
        }
      />
      {view === 'week' ? (
        <Week today={today} paths={certificationPaths} />
      ) : view === '12weeks' ? (
        <Weeks today={today} />
      ) : (
        <div className="flex flex-col gap-4">
          <DashboardKpis today={today} paths={certificationPaths} />
          <div className="grid gap-4 lg:grid-cols-2">
            <UpcomingExams paths={certificationPaths} />
            <ExpiringCertifications paths={certificationPaths} />
            <PlanProgress paths={certificationPaths} />
          </div>
        </div>
      )}
    </div>
  );
}

function useHealth() {
  const [health, setHealth] = useState<Health>({ state: 'loading' });
  useEffect(() => {
    fetch('/api/health')
      .then(async (response) => {
        const data = (await response.json()) as { today?: string; error?: string };
        setHealth(
          response.ok && data.today
            ? { state: 'ok', today: data.today }
            : { state: 'error', message: data.error ?? 'Could not check the server status' },
        );
      })
      .catch(() => setHealth({ state: 'error', message: 'Could not connect to the server' }));
  }, []);
  return health;
}

// The service date, kept current at midnight and when the tab is shown again.
function useServiceToday() {
  const [today, setToday] = useState(() => serviceToday());
  useEffect(() => {
    const refresh = () => setToday(serviceToday());
    const timer = setInterval(refresh, 60_000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, []);
  return today;
}

function Page({
  title,
  description,
  health,
  children,
}: {
  title: string;
  description?: string;
  health: Health;
  children?: ReactNode;
}) {
  return (
    <section aria-labelledby="page-title" className="flex flex-col gap-6">
      <header className="flex flex-col gap-2">
        <h1 id="page-title">{title}</h1>
        {description ? <p className="text-body text-muted-foreground">{description}</p> : null}
        {health.state === 'error' ? (
          <p role="alert" className="text-body-sm text-destructive">
            {healthText(health)}
          </p>
        ) : (
          <p role="status" className="text-caption text-muted-foreground">
            {healthText(health)}
          </p>
        )}
      </header>
      {children ?? <EmptyState className="break-keep" title="No features yet" />}
    </section>
  );
}

const tabBarClearance = 'calc(3.5rem + env(safe-area-inset-bottom) + 0.75rem)';

function AppRoutes() {
  const health = useHealth();
  // Fetch the other pages' chunks once the first screen has settled.
  useEffect(() => {
    const idle = window.requestIdleCallback ?? ((run: () => void) => window.setTimeout(run, 2000));
    idle(() => void preloadPages());
  }, []);
  const today = useServiceToday();
  return (
    <BrowserRouter useTransitions={false}>
      <SignInGate>
        <FirstRunGuide>
          <AppShell
            appName={appName}
            navigation="bottom-tabs"
            nav={nav}
            searchContent={searchContent}
            actions={
              <>
                <UserActionAlerts />
                <AccountActions />
              </>
            }
          >
            <RouteChange titles={pageTitles} appName={appName} />
            <OfflineBanner />
            <Suspense
              fallback={
                <div role="status" aria-label="Loading the page">
                  <Skeleton className="h-40 w-full" />
                </div>
              }
            >
              <Routes>
                <Route
                  path={pages.today}
                  element={
                    <Page title="Today" health={health}>
                      <ExamResults paths={certificationPaths} />
                      <TodayTasks paths={certificationPaths} />
                    </Page>
                  }
                />
                {/* #244 Week and 12 weeks are views of the Dashboard. */}
                <Route
                  path="/week"
                  element={<Navigate to={`${pages.dashboard}?view=week`} replace />}
                />
                <Route
                  path="/weeks"
                  element={<Navigate to={`${pages.dashboard}?view=12weeks`} replace />}
                />
                <Route
                  path={pages.dashboard}
                  element={
                    <Page title="Dashboard" health={health}>
                      <DashboardViews today={today} />
                    </Page>
                  }
                />
                <Route
                  path={pages.certifications}
                  element={<CertificationList paths={certificationPaths} />}
                />
                <Route
                  path={pages.newCertification}
                  element={<NewCertification paths={certificationPaths} />}
                />
                <Route
                  path={pages.certification}
                  element={<CertificationDetail paths={certificationPaths} />}
                />
                <Route
                  path={pages.editCertification}
                  element={<EditCertification paths={certificationPaths} />}
                />
                <Route path={pages.courseCertificates} element={<CourseCertificates />} />
                {/* #266 LevelPage renders its own header, like the course certificates page. */}
                <Route
                  path={pages.level}
                  element={<LevelPage goal="Certifications and English" />}
                />
                <Route
                  path={pages.settings}
                  element={
                    <Page title="Settings" health={health}>
                      <DataExport />
                      <DataImport />
                    </Page>
                  }
                />
                <Route path="*" element={<Navigate to={pages.today} replace />} />
              </Routes>
            </Suspense>
          </AppShell>
          <BottomTabBar primary={primaryNav} more={moreNav} />
          {/* Bottom toasts sit above the bottom tab bar (3.5rem plus the phone's safe area) instead of covering it. */}
          <Toaster
            // An open panel turns pointer input off outside itself; its Undo toast must still take a click (#411).
            toastOptions={{ className: 'pointer-events-auto' }}
            offset={{ bottom: tabBarClearance }}
            mobileOffset={{ bottom: tabBarClearance }}
          />
        </FirstRunGuide>
      </SignInGate>
    </BrowserRouter>
  );
}

export function App() {
  // One client for the whole app, kept in state so a re-render does not make a new one.
  const [queryClient] = useState(() =>
    // Screen tests want a failed load to show its error at once, without the retry (lib/query.test.tsx covers it).
    createQueryClient(
      import.meta.env.MODE === 'test' ? { defaultOptions: { queries: { retry: false } } } : {},
    ),
  );
  return (
    <QueryClientProvider client={queryClient}>
      <AppRoutes />
    </QueryClientProvider>
  );
}
