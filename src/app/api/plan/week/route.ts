import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { z } from 'zod';
import type { WeekRequest, WeekResponse } from '@/domain/plan';
import { guardPlanRequest, json } from '@/server/auth';

export const runtime = 'nodejs';
export const maxDuration = 120;

const WeekSchema = z.object({
  feedback: z.string(),
  focus: z.string(),
  tasks: z.array(z.object({ title: z.string(), minutes: z.number().int(), day: z.string(), activity_id: z.string() })),
});

const SYSTEM = `You are a practical coach inside TIMEFLOW, a personal time-tracking app. Plan ONE week for one goal.

You get: the goal and deadline, the user's starting point, their recurring routine, pending milestones, the weekly pace needed, what they actually logged last week and which of last week's tasks they finished.

Return:
- feedback: 1-2 honest, encouraging sentences about last week based only on the data (what went well, what slipped). If there is no data yet, say this is the first planned week.
- focus: one sentence naming this week's main focus, moving toward the next pending milestone.
- tasks: 3-6 concrete tasks for this week. Each has a specific title (what exactly to do, not "study French" but "Learn 30 food words with flashcards"), minutes (5-120), day ("Mon","Tue","Wed","Thu","Fri","Sat","Sun" or "Any"), and activity_id: the id of the closest matching activity from the user's list, or "".

Respect the routine's weekly load; if they fell behind last week, rebalance a little but stay sustainable. Write in English.`;

export async function POST(req: Request) {
  const denied = await guardPlanRequest(req);
  if (denied) return denied;

  let body: WeekRequest;
  try {
    body = (await req.json()) as WeekRequest;
  } catch {
    return json(400, { error: 'Invalid request.' });
  }
  if (!body?.goal?.name || !body.weekStart) return json(400, { error: 'Invalid request.' });

  const client = new Anthropic();
  try {
    const response = await client.beta.messages.parse({
      model: 'claude-opus-5-5',
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'medium', format: betaZodOutputFormat(WeekSchema) },
      system: SYSTEM,
      messages: [{ role: 'user', content: `Week plan request (JSON):\n${JSON.stringify(body, null, 2)}` }],
    });
    if (response.stop_reason === 'refusal' || !response.parsed_output) {
      return json(502, { error: 'Couldn’t plan this week. Try again.' });
    }
    const week: WeekResponse = response.parsed_output;
    return json(200, week);
  } catch (error) {
    if (error instanceof Anthropic.RateLimitError) return json(429, { error: 'Too many requests. Try again in a minute.' });
    if (error instanceof Anthropic.AuthenticationError) return json(503, { error: 'The server’s Anthropic API key is invalid.' });
    if (error instanceof Anthropic.APIError) return json(502, { error: `Planner error (${error.status ?? 'network'}).` });
    return json(500, { error: 'Unexpected error while planning.' });
  }
}
