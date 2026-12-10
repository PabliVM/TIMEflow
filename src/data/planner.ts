import type { PlanRequest, PlanResponse } from '@/domain/plan';
import { getSync, syncAvailable } from './index';

/** Pide un plan al servidor (/api/plan). Requiere sesión iniciada. */
export async function requestPlan(body: PlanRequest): Promise<PlanResponse> {
  const token = syncAvailable ? await getSync()?.idToken() : null;
  if (!token) throw new Error('Sign in (Settings › Data › Sync) to use AI planning.');
  let res: Response;
  try {
    res = await fetch('/api/plan', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
    });
  } catch {
    throw new Error('You’re offline. Connect to create a plan.');
  }
  const data = (await res.json().catch(() => null)) as (PlanResponse & { error?: string }) | null;
  if (!res.ok || !data) throw new Error(data?.error ?? 'Couldn’t create a plan.');
  return data;
}
