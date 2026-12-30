import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { useAppData } from '../context/AppDataContext';
import type { Stats } from '../types';

/** Fetches computed stats for a year/month and refetches whenever app data changes. */
export function useStats(year: number, month: number): { stats: Stats | null; loading: boolean } {
  const { dataVersion } = useAppData();
  const [stats, setStats] = useState<Stats | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    api
      .getStats(year, month, controller.signal)
      .then((next) => {
        setStats(next);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setLoading(false);
      });
    return () => controller.abort();
  }, [year, month, dataVersion]);

  return { stats, loading };
}
