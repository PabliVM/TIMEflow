import type { PlanRequest, PlanResponse, WeekRequest, WeekResponse } from '@/domain/plan';
import { getSync, syncAvailable } from './index';

/** Pide un plan al servidor (/api/plan). Requiere sesión iniciada. */
export function requestPlan(body: PlanRequest): Promise<PlanResponse> {
  return post<PlanResponse>('/api/plan', body);
}

/** Plan de la semana actual (/api/plan/week). */
export function requestWeek(body: WeekRequest): Promise<WeekResponse> {
  return post<WeekResponse>('/api/plan/week', body);
}

async function post<T>(url: string, body: unknown): Promise<T> {
  const token = syncAvailable ? await getSync()?.idToken() : null;
  if (!token) throw new Error('Sign in (Settings › Data › Sync) to use AI planning.');
  let res: Response;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
    });
  } catch {
    throw new Error('You’re offline. Connect to create a plan.');
  }
  const data = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!res.ok || !data) throw new Error(data?.error ?? 'Couldn’t create a plan.');
  return data;
}
