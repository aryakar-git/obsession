import { Suspense, useEffect, useState } from 'react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  CalendarRange,
  LayoutDashboard,
  ListChecks,
  LoaderCircle,
  Menu,
  NotebookPen,
  Settings as SettingsIcon,
  Target,
  Trophy,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useAppData } from '../context/AppDataContext';
import { useStats } from '../hooks/useStats';
import { todayStr, weekdayLabelsMondayFirst } from '../lib/dates';
import { BrandMark } from './BrandMark';

interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  end?: boolean;
}

const NAV: NavItem[] = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/daily', label: 'Daily goal board', icon: Target },
  { to: '/annual', label: 'Annual board', icon: Trophy },
  { to: '/monthly', label: 'Monthly board', icon: CalendarRange },
  { to: '/tasks', label: 'Tasks', icon: ListChecks },
  { to: '/notes', label: 'Daily notes', icon: NotebookPen },
  { to: '/settings', label: 'Settings', icon: SettingsIcon },
];

function isActivePath(pathname: string, item: NavItem): boolean {
  if (item.end) return pathname === item.to;
  return pathname === item.to || pathname.startsWith(`${item.to}/`);
}

function Brand() {
  return (
    <Link to="/" className="flex items-center gap-3 rounded-2xl px-1 py-1" aria-label="Obsession — go to dashboard">
      <BrandMark size={42} />
      <span className="min-w-0">
        <span className="block font-display text-[1.02rem] font-bold leading-tight tracking-wide text-gold-300">
          Obsession
        </span>
        <span className="mt-0.5 block text-[0.68rem] font-medium tracking-wide text-gold-200/75">
          Plan in ink. Finish in gold.
        </span>
      </span>
    </Link>
  );
}

function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  const { pathname } = useLocation();
  const { settings, dataVersion } = useAppData();
  const month = new Date().getMonth() + 1;
  const { stats } = useStats(settings.activeYear, month);
  const today = todayStr();
  const weekLetters = weekdayLabelsMondayFirst();
  const current = stats?.streak.current ?? 0;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="px-5 pb-6 pt-6">
        <Brand />
      </div>

      <nav className="flex-1 overflow-y-auto px-4" aria-label="Main navigation">
        <ul className="flex flex-col gap-1.5">
          {NAV.map((item) => {
            const active = isActivePath(pathname, item);
            const Icon = item.icon;
            return (
              <li key={item.to}>
                <Link
                  to={item.to}
                  className="nav-link"
                  data-active={active}
                  aria-current={active ? 'page' : undefined}
                  onClick={onNavigate}
                >
                  <span className="nav-icon">
                    <Icon size={18} strokeWidth={active ? 2.2 : 1.8} aria-hidden="true" />
                  </span>
                  {item.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      <div className="p-4">
        <div
          key={dataVersion}
          className="rounded-2xl border border-gold-300/16 bg-ink-950/45 p-4"
          aria-label={`Momentum: ${current}-day streak`}
        >
          <div className="flex items-baseline justify-between gap-2">
            <p className="text-[0.68rem] font-bold uppercase tracking-[0.18em] text-gold-200">Momentum</p>
            <p className="font-display text-sm font-bold text-gold-300">{settings.activeYear}</p>
          </div>
          <p className="mt-2 flex items-baseline gap-1.5">
            <span className="font-display text-2xl font-bold leading-none text-gold-300">{current}</span>
            <span className="text-xs text-cream-200">day streak</span>
          </p>
          <div className="mt-3 grid grid-cols-7 gap-1.5" aria-hidden="true">
            {weekdayLabelsMondayFirst().map((_, i) => {
              const day = stats?.week[i];
              const done = (day?.count ?? 0) > 0;
              const isToday = day?.date === today;
              return (
                <div key={weekLetters[i]} className="flex flex-col items-center gap-1">
                  <span
                    className={`h-2.5 w-2.5 rounded-full ${done ? 'bg-gold-300' : isToday ? 'border border-gold-300' : 'bg-ink-500'}`}
                  />
                  <span className={`text-[0.58rem] font-medium ${isToday ? 'text-gold-200' : 'text-cream-300/80'}`}>
                    {weekLetters[i].slice(0, 1)}
                  </span>
                </div>
              );
            })}
          </div>
          <p className="mt-2.5 text-[0.72rem] leading-snug text-cream-300">
            {current > 0 ? 'One task a day keeps the fire alive.' : 'Tick one task today to light the fire.'}
          </p>
        </div>
      </div>
    </div>
  );
}

export function AppShell() {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const { pathname } = useLocation();

  useEffect(() => {
    setDrawerOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!drawerOpen) return undefined;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setDrawerOpen(false);
    };
    window.addEventListener('keydown', onKey);
    const previous = document.documentElement.style.overflow;
    document.documentElement.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.documentElement.style.overflow = previous;
    };
  }, [drawerOpen]);

  return (
    <div className="min-h-dvh">
      <a
        href="#main-content"
        className="sr-only z-[100] rounded-lg bg-gold-300 px-4 py-2 font-semibold text-ink-950 focus:not-sr-only focus:fixed focus:left-4 focus:top-4"
      >
        Skip to content
      </a>

      {/* Desktop sidebar */}
      <aside className="sidebar fixed inset-y-0 left-0 z-40 hidden w-[268px] flex-col lg:flex">
        <SidebarContent />
      </aside>

      {/* Mobile top bar */}
      <header className="sticky top-0 z-40 flex items-center justify-between gap-3 border-b border-gold-300/15 bg-ink-950/85 px-4 py-3 backdrop-blur-md lg:hidden">
        <button
          type="button"
          className="btn btn-quiet btn-icon"
          onClick={() => setDrawerOpen(true)}
          aria-label="Open navigation"
          aria-expanded={drawerOpen}
          aria-controls="mobile-navigation"
        >
          <Menu size={20} />
        </button>
        <Link to="/" className="flex min-w-0 items-center gap-2.5" aria-label="Obsession — go to dashboard">
          <BrandMark size={32} />
          <span className="truncate font-display text-[0.98rem] font-bold tracking-wide text-gold-300">Obsession</span>
        </Link>
        <span className="w-10 shrink-0" aria-hidden="true" />
      </header>

      {/* Mobile drawer */}
      <AnimatePresence>
        {drawerOpen ? (
          <motion.div
            className="fixed inset-0 z-50 lg:hidden"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
          >
            <div
              className="absolute inset-0 bg-ink-950/75 backdrop-blur-sm"
              onClick={() => setDrawerOpen(false)}
              aria-hidden="true"
            />
            <motion.aside
              id="mobile-navigation"
              className="sidebar absolute inset-y-0 left-0 flex w-[292px] max-w-[86vw] flex-col shadow-2xl"
              role="dialog"
              aria-modal="true"
              aria-label="Navigation"
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ duration: 0.24, ease: [0.22, 0.8, 0.3, 1] }}
            >
              <button
                type="button"
                className="btn btn-quiet btn-icon absolute right-3 top-4 z-10"
                onClick={() => setDrawerOpen(false)}
                aria-label="Close navigation"
              >
                <X size={19} />
              </button>
              <SidebarContent onNavigate={() => setDrawerOpen(false)} />
            </motion.aside>
          </motion.div>
        ) : null}
      </AnimatePresence>

      <main id="main-content" className="lg:pl-[268px]">
        <div className="mx-auto w-full max-w-[1320px] px-4 pb-16 pt-6 sm:px-6 lg:px-9 lg:pt-9">
          <Suspense
            fallback={
              <div
                className="card card-edge flex flex-col items-center gap-3 px-6 py-20 text-center"
                role="status"
                aria-live="polite"
              >
                <LoaderCircle size={24} className="animate-spin text-gold-300" aria-hidden="true" />
                <p className="text-sm text-cream-200">Turning the page…</p>
              </div>
            }
          >
            <Outlet />
          </Suspense>
        </div>
      </main>
    </div>
  );
}
