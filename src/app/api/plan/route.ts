import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { z } from 'zod';
import type { PlanRequest, PlanResponse } from '@/domain/plan';
import { guardPlanRequest, json } from '@/server/auth';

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

export async function POST(req: Request) {
  const denied = await guardPlanRequest(req);
  if (denied) return denied;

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
