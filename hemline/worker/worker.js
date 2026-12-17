// Starts the Hemline collect workflow on time. GitHub's own schedule skipped 04:40 and a 07:56 test on 2026-12-17.
// Secret GH_TOKEN: fine-grained token, thehill-newsletter only, Actions read/write.
const URL = 'https://api.github.com/repos/LouisMoon1975/thehill-newsletter/actions/workflows/hemline-collect.yml/dispatches';

async function dispatch(env) {
  const r = await fetch(URL, {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.GH_TOKEN}`, Accept: 'application/vnd.github+json', 'User-Agent': 'hemline-trigger' },
    body: JSON.stringify({ ref: 'main' }),
  });
  if (r.status !== 204) throw new Error(`dispatch ${r.status}: ${await r.text()}`);
}

export default {
  async scheduled(event, env, ctx) { await dispatch(env); },
};
