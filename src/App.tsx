import { lazy, useEffect } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { MotionConfig } from 'framer-motion';
import { AlertTriangle, LoaderCircle, RefreshCw } from 'lucide-react';
import { AppShell } from './components/AppShell';
import { BrandMark } from './components/BrandMark';
import { AppDataProvider, useAppData } from './context/AppDataContext';
import { FeedbackProvider } from './context/FeedbackContext';

// Each page loads on demand so the charting library only ships with the pages that draw charts.
const Dashboard = lazy(() => import('./pages/Dashboard').then((m) => ({ default: m.Dashboard })));
const DailyGoalBoard = lazy(() => import('./pages/DailyGoalBoard').then((m) => ({ default: m.DailyGoalBoard })));
const AnnualBoard = lazy(() => import('./pages/AnnualBoard').then((m) => ({ default: m.AnnualBoard })));
const MonthlyBoard = lazy(() => import('./pages/MonthlyBoard').then((m) => ({ default: m.MonthlyBoard })));
const Tasks = lazy(() => import('./pages/Tasks').then((m) => ({ default: m.Tasks })));
const DailyNotes = lazy(() => import('./pages/DailyNotes').then((m) => ({ default: m.DailyNotes })));
const Settings = lazy(() => import('./pages/Settings').then((m) => ({ default: m.Settings })));

const PAGE_TITLES: Record<string, string> = {
  '/': 'Dashboard',
  '/daily': 'Daily Goal Board',
  '/annual': 'Annual board',
  '/monthly': 'Monthly board',
  '/tasks': 'Tasks',
  '/notes': 'Daily notes',
  '/settings': 'Settings',
};

/** Scrolls to the top on route change and keeps the browser tab title in step with the page. */
function RouteEffects() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
    const page = PAGE_TITLES[pathname];
    document.title = page ? `${page} · Obsession` : 'Obsession';
  }, [pathname]);
  return null;
}

function Splash({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative grid min-h-dvh place-items-center overflow-hidden px-4 py-12">
      <div className="page-bloom left-1/2 top-0 -translate-x-1/2 opacity-80" aria-hidden="true" />
      <div className="relative z-10 flex w-full max-w-md flex-col items-center gap-5 text-center">{children}</div>
    </div>
  );
}

function LoadingScreen() {
  return (
    <Splash>
      <BrandMark size={68} />
      <div>
        <p className="font-display text-2xl font-bold tracking-wide text-gold-300">Obsession</p>
        <p className="mt-1 text-[0.7rem] font-semibold uppercase tracking-[0.22em] text-gold-200/75">
          Plan in ink. Finish in gold.
        </p>
      </div>
      <div className="flex items-center gap-2.5 text-sm text-cream-200" role="status" aria-live="polite">
        <LoaderCircle size={18} className="animate-spin text-gold-300" aria-hidden="true" />
        Opening your boards…
      </div>
    </Splash>
  );
}

function LoadErrorScreen({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <Splash>
      <BrandMark size={60} />
      <div className="card card-edge w-full p-6 text-left sm:p-7" role="alert">
        <div className="flex items-start gap-3">
          <div className="icon-tile h-11 w-11 shrink-0 rounded-xl">
            <AlertTriangle size={20} className="text-ember-300" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h1 className="font-display text-xl font-semibold leading-snug text-gold-300">
              The boards could not be opened
            </h1>
            <p className="mt-1.5 break-words text-sm leading-relaxed text-cream-200">{message}</p>
          </div>
        </div>
        <p className="mt-4 text-xs leading-relaxed text-cream-300">
          Your data lives in the local server. Make sure it is running — <code className="font-mono text-gold-200">npm run dev</code>{' '}
          starts both the API and this interface, or <code className="font-mono text-gold-200">npm start</code> serves the built
          app — then try again.
        </p>
        <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-gold-300/12 pt-4">
          <button type="button" className="btn btn-gold" onClick={onRetry}>
            <RefreshCw size={16} aria-hidden="true" />
            Try again
          </button>
        </div>
      </div>
    </Splash>
  );
}

function AppRoutes() {
  const { ready, loadError, retryInitialLoad } = useAppData();

  if (!ready && loadError) return <LoadErrorScreen message={loadError} onRetry={retryInitialLoad} />;
  if (!ready) return <LoadingScreen />;

  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route index element={<Dashboard />} />
        <Route path="daily" element={<DailyGoalBoard />} />
        <Route path="annual" element={<AnnualBoard />} />
        <Route path="monthly" element={<MonthlyBoard />} />
        <Route path="tasks" element={<Tasks />} />
        <Route path="notes" element={<DailyNotes />} />
        <Route path="settings" element={<Settings />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <FeedbackProvider>
        <AppDataProvider>
          <RouteEffects />
          <AppRoutes />
        </AppDataProvider>
      </FeedbackProvider>
    </MotionConfig>
  );
}
