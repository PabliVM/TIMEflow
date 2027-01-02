// Devuelve la versión desplegada (se fija al compilar, igual que en el cliente).
export const dynamic = 'force-static';

export function GET() {
  return Response.json({ build: process.env.NEXT_PUBLIC_BUILD_ID ?? '' }, { headers: { 'Cache-Control': 'no-store' } });
}
