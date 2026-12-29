import { useEffect, useMemo, useState } from 'react';
import type { AppSettings, ServiceType } from '../types/transit';
import {
  fetchMetroOperation, fetchOdptMetroTimetables, metroConfig,
  type MetroFailure, type MetroOperation,
} from './odptClient';
import { clearOdptTimetables, setOdptLineTimetables } from './realTimetableStore';

interface TimetableStatus {
  counts: Record<string, number>;
  fetchedAt: number;
  issue?: MetroFailure;
}

export function useMetro(settings: AppSettings, serviceType: ServiceType, day: string, live: boolean, now: number) {
  const config = useMemo(() => metroConfig(settings.odptToken, settings.odptProxyUrl),
    [settings.odptToken, settings.odptProxyUrl]);
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState<TimetableStatus>();
  const [operation, setOperation] = useState<MetroOperation>();

  useEffect(() => {
    clearOdptTimetables();
    setStatus(undefined);
    if (!config) return;
    const controller = new AbortController();
    const { signal } = controller;
    // StrictModeの初回マウントでは同じリクエストを二重送信しない。
    const timer = setTimeout(async () => {
      const result = await fetchOdptMetroTimetables(config, serviceType, signal);
      if (signal.aborted) return;
      setOdptLineTimetables(serviceType, result.trips);
      const counts = Object.fromEntries(Object.entries(result.trips).map(([id, trips]) => [id, trips.length]));
      setStatus({ counts, fetchedAt: result.fetchedAt, issue: result.issue });
    }, 0);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [config, serviceType, day, attempt]);

  const blocked = status?.issue === 'auth' || status?.issue === 'limit';
  useEffect(() => {
    setOperation(undefined);
    if (!config || !live || blocked) return;
    let controller: AbortController | undefined;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      clearTimeout(timer);
      controller?.abort();
      if (document.hidden) return;
      controller = new AbortController();
      const { signal } = controller;
      const data = await fetchMetroOperation(config, signal);
      if (signal.aborted) return;
      setOperation(data);
      if (data.issue !== 'auth' && data.issue !== 'limit') timer = setTimeout(poll, data.refreshAfterMs ?? 60000);
    };
    timer = setTimeout(poll, 0);
    document.addEventListener('visibilitychange', poll);
    return () => {
      clearTimeout(timer);
      controller?.abort();
      document.removeEventListener('visibilitychange', poll);
    };
  }, [config, live, blocked, attempt]);

  useEffect(() => {
    if (!config || !status?.issue || blocked) return;
    const retry = () => { if (!document.hidden) setAttempt(n => n + 1); };
    window.addEventListener('online', retry);
    return () => window.removeEventListener('online', retry);
  }, [config, status, blocked]);

  const expired = operation?.expiresAt != null && operation.expiresAt <= now;
  return {
    configured: !!config, status, live,
    count: Object.keys(status?.counts ?? {}).length,
    operation: expired ? undefined : operation,
    alerts: live && !expired ? operation?.alerts ?? [] : [],
    retry: () => setAttempt(n => n + 1),
  };
}

export type MetroState = ReturnType<typeof useMetro>;

export function metroDateTime(epoch: number) {
  return new Date(epoch).toLocaleString('ja-JP', {
    timeZone: 'Asia/Tokyo', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit',
  });
}
