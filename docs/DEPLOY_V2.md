# Interests v2 — Deploy & Playtest Checklist

## 1. Realtime Room Server (`apps/worker` → Cloudflare Workers Free)

### Automatic deploy (recommended)

[ci.yml](../.github/workflows/ci.yml) runs `deploy-worker` on pushes to `main` after `quality` and `e2e` pass, then verifies `/api/health` matches `PROTOCOL_VERSION` in `packages/v2-protocol/src/index.ts`.

One-time GitHub repository secret setup (Settings → Secrets and variables → Actions):
- `CLOUDFLARE_API_TOKEN`: Cloudflare API token created with the **Edit Cloudflare Workers** template scoped to your account.
- `CLOUDFLARE_ACCOUNT_ID`: Your Cloudflare account ID.

### Manual deploy fallback

1. Authenticate Wrangler (one-time interactive login):
   ```bash
   pnpm --filter @interests/worker exec wrangler login
   ```
2. Deploy the Worker and SQLite-backed `GameRoom` Durable Object:
   ```bash
   pnpm --filter @interests/worker run deploy
   ```
3. Verify the deployed health endpoint reports the expected `protocolVersion`:
   ```bash
   curl https://interests-v2-worker.edumarcano.workers.dev/api/health
   ```

## 2. Mobile Frontend (`apps/web` → Vercel Free)

1. Import the repository in Vercel with Root Directory set to `apps/web` (or run `vercel --prod` from `apps/web`).
2. Set environment variable (Production scope):
   - `VITE_API_BASE_URL` = your deployed Cloudflare Worker URL (no trailing slash).
3. Deploy and always open the canonical production alias: `https://interests-game.vercel.app/`.

> **Preview URL note:** Worker CORS is intentionally locked to the production origin (`https://interests-game.vercel.app`). Per-deployment Vercel preview URLs (`*.vercel.app`) are rejected with `403 FORBIDDEN_ORIGIN`. Test PRs locally with `pnpm dev` / `pnpm test:e2e`.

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
