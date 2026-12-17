"""Check (and with --fix, set) the Cloudflare Pages settings for hemline-herald, instead of clicking the dashboard.

Why: on 2026-12-16 the dashboard saved Build watch paths empty (the chip needs Enter) and every deploy was skipped.
Uses this PC's wrangler login (never prints the token). Run from anywhere:
    python hemline/worker/pages_settings.py          # check only
    python hemline/worker/pages_settings.py --fix    # set the values below
"""
import json, re, subprocess, sys, urllib.request, os

WANT = {'path_includes': ['hemline/*'], 'path_excludes': [], 'deployments_enabled': True}
PROJECT = 'hemline-herald'
CFG = os.path.expandvars(r'%APPDATA%\xdg.config\.wrangler\config\default.toml')

subprocess.run('npx.cmd --yes wrangler@4 whoami', shell=True, capture_output=True)  # refreshes the login token
tok = re.search(r'oauth_token\s*=\s*"([^"]+)"', open(CFG, encoding='utf-8').read()).group(1)


def api(path, method='GET', body=None):
    req = urllib.request.Request('https://api.cloudflare.com/client/v4' + path, method=method,
                                 data=json.dumps(body).encode() if body else None,
                                 headers={'Authorization': 'Bearer ' + tok, 'Content-Type': 'application/json'})
    try:
        return json.load(urllib.request.urlopen(req, timeout=30))
    except urllib.error.HTTPError as e:
        return json.loads(e.read() or b'{}')


acc = api('/accounts')['result'][0]['id']
url = f'/accounts/{acc}/pages/projects/{PROJECT}'
src = api(url)['result']['source']
cfg = src['config']
bad = {k: cfg.get(k) for k, v in WANT.items() if cfg.get(k) != v}
if not bad:
    print('OK', {k: cfg.get(k) for k in WANT})
    sys.exit(0)
print('DIFFERENT:', bad, '-> want', {k: WANT[k] for k in bad})
if '--fix' not in sys.argv:
    sys.exit(1)
r = api(url, 'PATCH', {'source': {'type': src['type'], 'config': {**cfg, **WANT}}})
cfg = api(url)['result']['source']['config']
ok = all(cfg.get(k) == v for k, v in WANT.items())
print('FIXED' if ok else f"FIX FAILED: {r.get('errors')}", {k: cfg.get(k) for k in WANT})
sys.exit(0 if ok else 1)
