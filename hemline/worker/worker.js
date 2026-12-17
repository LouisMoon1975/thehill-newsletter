// Starts the Hemline collect workflow on time. GitHub's own schedule skipped 04:40 and a 07:56 test on 2026-12-17.
// Secret GH_TOKEN: fine-grained token, thehill-newsletter only, Actions read/write.
// Secret RUN_KEY: lets a manual re-collect run on demand: POST / with header "Authorization: Bearer <RUN_KEY>".
// The local copy of RUN_KEY is in %USERPROFILE%\.hemline\run_key (never in the repo).
const URL = 'https://api.github.com/repos/LouisMoon1975/thehill-newsletter/actions/workflows/hemline-collect.yml/dispatches';

async function dispatch(env) {
  const r = await fetch(URL, {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.GH_TOKEN}`, Accept: 'application/vnd.github+json', 'User-Agent': 'hemline-trigger' },
    body: JSON.stringify({ ref: 'main' }),
  });
  if (r.status !== 204) throw new Error(`dispatch ${r.status}: ${await r.text()}`);
}

const same = (a, b) => {
  const x = new TextEncoder().encode(a), y = new TextEncoder().encode(b);
  return x.length === y.length && crypto.subtle.timingSafeEqual(x, y);
};

export default {
  async scheduled(event, env, ctx) { await dispatch(env); },
  // ponytail: one shared key, no rate limit; GitHub's concurrency group already runs one collect at a time.
  async fetch(req, env) {
    if (req.method !== 'POST') return new Response('not found', { status: 404 });
    if (!env.RUN_KEY || !same(req.headers.get('Authorization') || '', `Bearer ${env.RUN_KEY}`)) return new Response('no', { status: 403 });
    await dispatch(env);
    return new Response('collect started\n');
  },
};
