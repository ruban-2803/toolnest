# Feedback service (not deployed)

The website's "Did this tool work for you?" widget stays hidden until this
small service exists. It is a separate Cloudflare Worker with its own free
D1 (SQLite) database, so it never touches the main website's Worker.

**Cost:** both fit within Cloudflare's free plan at this site's traffic
(Workers free plan: 100,000 requests/day; D1 free plan: 5 GB storage).
Check Cloudflare's current pricing page before deploying.

**What is stored:** tool ID, yes/no, optional comment (max 500 characters),
timestamp. No IP address, user agent, cookies, file names or file contents.

## One-time setup (about 10 minutes)

Run these from this folder (`services/feedback-worker/`). `npx wrangler`
downloads Cloudflare's command-line tool the first time.

1. Log in: `npx wrangler login` (opens your browser).
2. Create the database: `npx wrangler d1 create zeftora-feedback`
   and copy the `database_id` it prints.
3. `cp wrangler.toml.example wrangler.toml` and paste the ID into `database_id`.
4. Create the table: `npx wrangler d1 execute zeftora-feedback --remote --file=schema.sql`
5. Deploy the service: `npx wrangler deploy`. It prints a URL such as
   `https://zeftora-feedback.<your-account>.workers.dev`.
6. Turn the widget on in the website: create a file named `.env` in the
   project root containing
   `PUBLIC_FEEDBACK_ENDPOINT=https://zeftora-feedback.<your-account>.workers.dev`
   then run `npm run build` and deploy `dist/` as usual. The privacy policy
   automatically gains a "Tool feedback" section in that build.

## Reading feedback

```bash
npx wrangler d1 execute zeftora-feedback --remote --command \
  "SELECT tool_id, vote, COUNT(*) AS votes FROM feedback GROUP BY tool_id, vote ORDER BY tool_id"
npx wrangler d1 execute zeftora-feedback --remote --command \
  "SELECT created_at, tool_id, vote, message FROM feedback WHERE message IS NOT NULL ORDER BY created_at DESC LIMIT 50"
```

## Spam protection

Requests are only accepted from `ALLOWED_ORIGIN`, bodies are capped at 2 KB
and comments at 500 characters. If spam appears, add a Cloudflare rate-limiting
rule for the Worker's URL in the dashboard.
