# News Rewrite Rule Worker — NO AI, Cloudflare Free Plan

Open-source (zero dependencies, plain JavaScript) Cloudflare Worker that
turns an RSS news article into a textually unique article **without any AI
model**: Bengali/English synonym replacement (simultaneous, longest-phrase
first), Bengali digit conversion, comma-clause rotation, and middle
paragraph swapping. Deterministic (seeded by the article text), so the
same input always yields the same rewrite.

Used by the news portal pipeline:

```
RSS feeds -> plagiarism check (Laravel) -> POST /rewrite (this Worker)
          -> plagiarism re-check (Laravel) -> publish / draft
```

> Honest limits: rule-based spinning is not paraphrasing "understanding".
> It reliably lowers verbatim similarity (checked by the portal after
> every rewrite), but word choices can occasionally be imperfect.
> Keep the portal in draft-review mode and extend the dictionaries in
> `src/index.js` (`PHRASES_BN`, `WORDS_BN`, `PHRASES_EN`, `WORDS_EN`)
> with your own newsroom vocabulary.

## Option A — Deploy with Wrangler (2 minutes)

```bash
cd cloudflare/news-rewrite-rule-worker
npx wrangler login
npx wrangler secret put REWRITE_SECRET   # optional, recommended
npx wrangler deploy
```

## Option B — Host the code on GitHub, deploy from Cloudflare

1. Create a GitHub repository and push this folder's contents
   (`src/index.js`, `wrangler.toml`, `package.json`, `README.md`).
2. Cloudflare Dashboard → **Workers & Pages → Create → Import a repository**
   → connect GitHub → select the repo.
3. Build command: *(leave empty)* · Deploy command: `npx wrangler deploy`
4. Deploy. Every push to GitHub then redeploys automatically
   (Workers Builds, free tier).

## Configure the portal

Admin → Web Setup → **News Rewrite Setup**:

- Enable News Rewrite: ON
- Rewrite Provider: `Rule-based Worker (No AI, Open-source)`
- Rule Worker URL: `https://news-rewrite-rule-worker.<your-subdomain>.workers.dev/rewrite`
- Rule Worker Secret: same value as `REWRITE_SECRET` (if set)

## API

`POST /rewrite`

```json
{
  "title": "Original headline",
  "content": "Full plain-text article…",
  "strong": true
}
```

`Authorization: Bearer <REWRITE_SECRET>` header is required only when the
secret is configured. `strong: true` (sent by the portal automatically
when its first-pass similarity was too high) applies replacements more
aggressively.

Response:

```json
{ "title": "…", "content": "<p>…</p><p>…</p>", "mode": "rule" }
```

`GET /` or `GET /health` returns `{ "ok": true, "mode": "rule" }`.
