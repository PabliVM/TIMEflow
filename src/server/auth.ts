import { createRemoteJWKSet, jwtVerify } from 'jose';
import { firebaseConfig } from '@/data/firebase-config';

const JWKS = createRemoteJWKSet(new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'));

export const json = (status: number, body: unknown) => Response.json(body, { status });

/** Verifica el token de Firebase; devuelve una respuesta de error o null si puede continuar. */
export async function guardPlanRequest(req: Request): Promise<Response | null> {
  if (!process.env.ANTHROPIC_API_KEY) return json(503, { error: 'AI planning isn’t set up yet (missing ANTHROPIC_API_KEY on the server).' });
  const token = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
  const projectId = firebaseConfig?.projectId;
  let user: string | null = null;
  if (token && projectId) {
    try {
      const { payload } = await jwtVerify(token, JWKS, { issuer: `https://securetoken.google.com/${projectId}`, audience: projectId });
      user = typeof payload.email === 'string' ? payload.email.toLowerCase() : String(payload.sub ?? '');
    } catch {
      user = null;
    }
  }
  if (!user) return json(401, { error: 'Sign in (Settings › Data › Sync) to use AI planning.' });
  const allowed = process.env.PLAN_ALLOWED_EMAILS?.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  if (allowed?.length && !allowed.includes(user)) return json(403, { error: 'This account can’t use AI planning.' });
  return null;
}
