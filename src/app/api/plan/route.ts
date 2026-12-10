import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { z } from 'zod';
import { firebaseConfig } from '@/data/firebase-config';
import type { PlanRequest, PlanResponse } from '@/domain/plan';

export const runtime = 'nodejs';
export const maxDuration = 120;

const PlanSchema = z.object({
  summary: z.string(),
  routine: z.array(
    z.object({
      title: z.string(),
      times_per_week: z.number().int(),
      minutes: z.number().int(),
      activity_id: z.string(),
      notes: z.string(),
    }),
  ),
  milestones: z.array(z.object({ name: z.string(), target_date: z.string() })),
  first_week: z.array(z.string()),
});

const SYSTEM = `You are a practical coach inside TIMEFLOW, a personal time-tracking app. The user gives you one goal, a deadline and their honest starting point. Build a realistic plan to get from that starting point to the goal by the deadline.

Return:
- summary: 2-4 plain sentences on the approach and how many weeks are available. Be honest if the deadline is tight and say what is realistic.
- routine: 2-6 recurring weekly activities. Each has a short title, times_per_week (1-7), minutes per session, and notes (one sentence: what to do or how to progress it). Set activity_id to the id of the closest matching activity from the user's list, or "" if none fits.
- milestones: 3-6 intermediate checkpoints between today and the deadline, in date order, each with a target_date in YYYY-MM-DD between today and the deadline. Do not repeat milestones the user already has.
- first_week: 3-5 concrete actions for the first 7 days.

Keep total weekly load sustainable for someone with a normal job. Write in English. Use metric units.`;

const JWKS = createRemoteJWKSet(new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'));

async function verifyUser(req: Request): Promise<string | null> {
  const token = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
  const projectId = firebaseConfig?.projectId;
  if (!token || !projectId) return null;
  try {
    const { payload } = await jwtVerify(token, JWKS, { issuer: `https://securetoken.google.com/${projectId}`, audience: projectId });
    return typeof payload.email === 'string' ? payload.email.toLowerCase() : String(payload.sub ?? '');
  } catch {
    return null;
  }
}

const json = (status: number, body: unknown) => Response.json(body, { status });

export async function POST(req: Request) {
  if (!process.env.ANTHROPIC_API_KEY) return json(503, { error: 'AI planning isn’t set up yet (missing ANTHROPIC_API_KEY on the server).' });
  const user = await verifyUser(req);
  if (!user) return json(401, { error: 'Sign in (Settings › Data › Sync) to use AI planning.' });
  const allowed = process.env.PLAN_ALLOWED_EMAILS?.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  if (allowed?.length && !allowed.includes(user)) return json(403, { error: 'This account can’t use AI planning.' });

  let body: PlanRequest;
  try {
    body = (await req.json()) as PlanRequest;
  } catch {
    return json(400, { error: 'Invalid request.' });
  }
  if (!body?.goal?.name || !body.today) return json(400, { error: 'Invalid request.' });

  const client = new Anthropic();
  try {
    const response = await client.beta.messages.parse({
      model: 'claude-opus-5-5',
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'medium', format: betaZodOutputFormat(PlanSchema) },
      system: SYSTEM,
      messages: [{ role: 'user', content: `Plan request (JSON):\n${JSON.stringify(body, null, 2)}` }],
    });
    if (response.stop_reason === 'refusal' || !response.parsed_output) {
      return json(502, { error: 'Couldn’t create a plan for this goal. Try rewording it.' });
    }
    const plan: PlanResponse = response.parsed_output;
    return json(200, plan);
  } catch (error) {
    if (error instanceof Anthropic.RateLimitError) return json(429, { error: 'Too many requests. Try again in a minute.' });
    if (error instanceof Anthropic.AuthenticationError) return json(503, { error: 'The server’s Anthropic API key is invalid.' });
    if (error instanceof Anthropic.APIError) return json(502, { error: `Planner error (${error.status ?? 'network'}).` });
    return json(500, { error: 'Unexpected error while planning.' });
  }
}
