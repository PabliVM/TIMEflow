# TIMEFLOW

- All user-facing app text (labels, buttons, toasts, errors, empty states, CSV headers, dates) is **English**. Date/number locale: `en-GB`.
- Do not translate user data: category, activity and subactivity names (seed and migrations match them by name).
- Navigation: My Time · Targets · Insights · Settings.
- Layers: `src/domain` (pure rules) · `src/data` (Repository: IndexedDB + Firebase sync) · `src/state` · `src/ui`.
- Before pushing: `npx tsc --noEmit && npx eslint . && npm test && npm run build`.
- AI plans: `src/app/api/plan/route.ts` (Claude via `@anthropic-ai/sdk`, needs `ANTHROPIC_API_KEY` on Vercel; Firebase ID token required).
