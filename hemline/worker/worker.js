// Starts the Hemline collect workflow on time. GitHub's own schedule skipped 04:40 and a 07:56 test on 2026-12-17.
// Secret GH_TOKEN: fine-grained token, thehill-newsletter only, Actions read/write.
// Secret RUN_KEY: lets a manual re-collect run on demand: POST / with header "Authorization: Bearer <RUN_KEY>".
// The local copy of RUN_KEY is in %USERPROFILE%\.hemline\run_key (never in the repo).
// Secrets TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID: warn the owner when GH_TOKEN fails or is about to expire.
// All secrets are pushed from the PC vault: SECURE_PROJECT_TEMPLATE\vault.ps1 (decision: 토큰_관리_결정.md).
const URL = 'https://api.github.com/repos/LouisMoon1975/thehill-newsletter/actions/workflows/hemline-collect.yml/dispatches';

async function telegram(env, text) {
  if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID) return;
  await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: env.TELEGRAM_CHAT_ID, text }),
  });
}

const WARN_DAYS = [30, 14, 7, 3, 2, 1, 0];

async function dispatch(env) {
  const r = await fetch(URL, {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.GH_TOKEN}`, Accept: 'application/vnd.github+json', 'User-Agent': 'hemline-trigger' },
    body: JSON.stringify({ ref: 'main' }),
  });
  if (r.status !== 204) {
    const body = await r.text();
    await telegram(env, `⚠️ Hemline: GitHub refused the 04:40 collect (${r.status}). If 401, GH_TOKEN expired or was revoked: make a new token, then vault.ps1 set + push.`);
    throw new Error(`dispatch ${r.status}: ${body}`);
  }
  // GitHub sends the token's expiry on every reply, e.g. "2027-12-16 00:00:00 +0700".
  const exp = r.headers.get('github-authentication-token-expiration');
  if (exp) {
    const days = Math.floor((Date.parse(exp.replace(' ', 'T').replace(' ', '')) - Date.now()) / 86400000);
    if (WARN_DAYS.includes(days)) await telegram(env, `🔑 Hemline: GH_TOKEN (hemline-trigger) expires in ${days} day(s), on ${exp.slice(0, 10)}. Renew it, then vault.ps1 set + push.`);
  }
}

const same = (a, b) => {
  const x = new TextEncoder().encode(a), y = new TextEncoder().encode(b);
  return x.length === y.length && crypto.subtle.timingSafeEqual(x, y);
};

// 05:45 ICT: did today's issue go live? Covers a routine that failed or never ran.
async function checkPublished(env) {
  const today = new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10);
  let date = '?';
  try { date = (await (await fetch('https://hemline-herald.pages.dev/data/issue.json', { cf: { cacheTtl: 0 } })).json()).date; } catch (e) { date = `error ${e.message}`; }
  if (date !== today) await telegram(env, `⚠️ The Hemline Herald: today's issue (${today}) is not live at 05:45. The site still shows ${date}.`);
}

export default {
  async scheduled(event, env, ctx) {
    if (event.cron === '45 22 * * *') return checkPublished(env);
    await dispatch(env);
  },
  // ponytail: one shared key, no rate limit; GitHub's concurrency group already runs one collect at a time.
  async fetch(req, env) {
    if (req.method !== 'POST') return new Response('not found', { status: 404 });
    if (!env.RUN_KEY || !same(req.headers.get('Authorization') || '', `Bearer ${env.RUN_KEY}`)) return new Response('no', { status: 403 });
    await dispatch(env);
    return new Response('collect started\n');
  },
};
