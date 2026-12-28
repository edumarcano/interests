# Interests v2 — Deploy & Playtest Checklist

## 1. Deploy Realtime Room Server (`apps/worker` → Cloudflare Workers Free)

1. Authenticate Wrangler (one-time interactive login):
   ```bash
   pnpm --filter @interests/worker exec wrangler login
   ```
2. Deploy the Worker and SQLite-backed `GameRoom` Durable Object:
   ```bash
   pnpm --filter @interests/worker run deploy
   ```
3. Note the deployed Worker URL (e.g., `https://interests-v2-worker.<subdomain>.workers.dev`).

## 2. Deploy Mobile Frontend (`apps/web` → Vercel Free)

1. Import the repository in Vercel with Root Directory set to `apps/web` (or run `vercel --prod` from `apps/web`).
2. Set environment variable:
   - `VITE_API_BASE_URL` = your deployed Cloudflare Worker URL (no trailing slash).
3. Deploy and note the production Vercel URL (e.g., `https://interests-game.vercel.app`).

## 3. Lock Down Worker CORS

Update `ALLOWED_ORIGIN` in [apps/worker/wrangler.toml](../apps/worker/wrangler.toml) (or via `wrangler secret put` / dashboard vars) to your exact Vercel origin, then re-deploy the Worker:
```bash
pnpm --filter @interests/worker run deploy
```

> **Local dev note:** `apps/worker`'s `dev` script passes `--var ALLOWED_ORIGIN:http://127.0.0.1:5173,http://localhost:5173` so `pnpm dev` accepts local WebSocket upgrades out of the box (Vite's proxy does not rewrite `Origin`). If you use a different local port or origin, add `ALLOWED_ORIGIN=<your-origin>` in `apps/worker/.dev.vars` (gitignored).

## 4. Playtest Gate (Before Adding Any New Features)

Play one live 3–5 player match on real phones around a table:
- Verify 4-letter code + invite link + QR code join cleanly on iOS Safari and Android Chrome.
- Verify zero vertical page scrolling on small phones (`320×568` and `390×650`).
- Verify 15s auction timer, 3s anti-snipe extension, and brass bell audio cue.
- Verify 1-tap loan request, rival funding, and Round Slip auto-settlement.
- Verify phone lock/refresh mid-match reconnects to the exact same seat and Secret Goal.
