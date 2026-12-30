import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { api, errorMessage } from '../lib/api';
import type { GoalWithProgress, Settings, Task } from '../types';

interface AppDataValue {
  goals: GoalWithProgress[];
  tasks: Task[];
  settings: Settings;
  ready: boolean;
  loadError: string | null;
  /** Increments whenever goals/tasks change, so stats and other derived queries refetch. */
  dataVersion: number;
  refresh: () => Promise<void>;
  retryInitialLoad: () => void;
  updateSettings: (patch: Partial<Settings>) => Promise<void>;
}

const AppDataContext = createContext<AppDataValue | null>(null);

export function useAppData(): AppDataValue {
  const value = useContext(AppDataContext);
  if (!value) throw new Error('useAppData must be used inside AppDataProvider');
  return value;
}

const FALLBACK_SETTINGS: Settings = {
  displayName: 'Visionary',
  activeYear: new Date().getFullYear(),
};

export function AppDataProvider({ children }: { children: ReactNode }) {
  const [goals, setGoals] = useState<GoalWithProgress[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [settings, setSettings] = useState<Settings>(FALLBACK_SETTINGS);
  const [ready, setReady] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [dataVersion, setDataVersion] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const seqRef = useRef(0);

  const refresh = useCallback(async () => {
    const seq = seqRef.current + 1;
    seqRef.current = seq;
    try {
      const [nextGoals, nextTasks, nextSettings] = await Promise.all([api.getGoals(), api.getTasks(), api.getSettings()]);
      if (seq !== seqRef.current) return;
      setGoals(nextGoals);
      setTasks(nextTasks);
      setSettings({ displayName: nextSettings.displayName, activeYear: nextSettings.activeYear });
      setReady(true);
      setLoadError(null);
      setDataVersion((v) => v + 1);
    } catch (err) {
      if (seq !== seqRef.current) return;
      // Only block the whole app if we have never loaded successfully.
      setReady((wasReady) => {
        if (!wasReady) setLoadError(errorMessage(err));
        return wasReady;
      });
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh, attempt]);

  const updateSettings = useCallback(async (patch: Partial<Settings>) => {
    const res = await api.updateSettings(patch);
    setSettings({ displayName: res.displayName, activeYear: res.activeYear });
    setDataVersion((v) => v + 1);
  }, []);

  const retryInitialLoad = useCallback(() => {
    setLoadError(null);
    setAttempt((a) => a + 1);
  }, []);

  const value = useMemo<AppDataValue>(
    () => ({ goals, tasks, settings, ready, loadError, dataVersion, refresh, retryInitialLoad, updateSettings }),
    [goals, tasks, settings, ready, loadError, dataVersion, refresh, retryInitialLoad, updateSettings],
  );

  return <AppDataContext.Provider value={value}>{children}</AppDataContext.Provider>;
}
