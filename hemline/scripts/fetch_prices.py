"""Yahoo daily closes -> prices.json, plus px/<symbol>.json with daily open/high/low/close/volume for the chart. Big move = |last day %| >= 2 x average |daily %| of the 20 days before it."""
import json, re, sys, time, pathlib, urllib.request, urllib.parse
from datetime import datetime, timezone

UA = 'HemlineHerald-price/0.1'
GROUPS = [
    ('Indexes', [('^GSPC', 'S&P 500'), ('^IXIC', 'Nasdaq'), ('^DJI', 'Dow')]),
    ('Currencies', [('KRW=X', 'USD/KRW'), ('VND=X', 'USD/VND'), ('DX-Y.NYB', 'Dollar index'),
                    ('CNY=X', 'USD/CNY'), ('IDR=X', 'USD/IDR'), ('BDT=X', 'USD/BDT')]),
    ('Big Tech', [('NVDA', 'Nvidia'), ('MSFT', 'Microsoft'), ('AAPL', 'Apple'),
                  ('GOOGL', 'Alphabet'), ('AMZN', 'Amazon'), ('META', 'Meta'), ('TSLA', 'Tesla')]),
    # listed 2026: SpaceX Jun 12, Anthropic Nov 19 (no big-move mark until 21 closes exist). Add OpenAI when it lists.
    ('AI', [('ANT', 'Anthropic'), ('SPCX', 'SpaceX'), ('TSM', 'TSMC')]),
    ('Retail & apparel', [('TGT', 'Target'), ('WMT', 'Walmart'), ('KSS', "Kohl's"), ('GAP', 'Gap Inc.'), ('LEVI', "Levi's"),
                          ('GIL', 'Gildan'), ('ANF', 'Abercrombie'), ('ITX.MC', 'Inditex'), ('M', "Macy's")]),
    ('Korea', [('PKX', 'POSCO Holdings'), ('SKHY', 'SK hynix')]),
]

def is_big(closes):
    if len(closes) < 22: return False, None
    mv = [abs(b / a - 1) * 100 for a, b in zip(closes, closes[1:])]
    avg = sum(mv[-21:-1]) / 20
    return mv[-1] >= 2 * avg and mv[-1] > 0.05, round(avg, 3)

def drop_spikes(rows):
    """Yahoo FX has one-day bad ticks: far from both neighbours while the neighbours agree."""
    out = rows[:1]
    for i in range(1, len(rows) - 1):
        a, v, b = out[-1][1], rows[i][1], rows[i + 1][1]
        if abs(v / a - 1) > .015 and abs(v / b - 1) > .015 and abs(a / b - 1) < .01: continue
        out.append(rows[i])
    return out + rows[-1:]

def chart(sym):
    u = f'https://query1.finance.yahoo.com/v8/finance/chart/{urllib.parse.quote(sym)}?range=1y&interval=1d'
    for wait in (0, 3, 10):
        time.sleep(wait)
        try:
            r = json.load(urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': UA}), timeout=20))['chart']['result'][0]
            break
        except Exception as e: err = e
    else: raise err
    off = r['meta'].get('gmtoffset', 0)
    rows, bars, q = {}, {}, r['indicators']['quote'][0]
    for k, (t, c) in enumerate(zip(r['timestamp'], q['close'])):
        if c is None: continue
        d = datetime.fromtimestamp(t + off, timezone.utc).strftime('%Y-%m-%d'); rows[d] = c
        o, h, l = (q[x][k] if q[x][k] is not None else c for x in ('open', 'high', 'low'))
        bars[d] = [o, max(h, o, c), min(l, o, c), c, (q.get('volume') or [0] * len(q['close']))[k] or 0]
    # Yahoo leaves the last daily close empty for hours after the bell; the meta price is that day's close once the session is over
    t, c = r['timestamp'][-1], r['indicators']['quote'][0]['close'][-1]
    if c is None and r['meta'].get('regularMarketPrice') and r['meta'].get('regularMarketTime', 0) >= t:
        d, c = datetime.fromtimestamp(t + off, timezone.utc).strftime('%Y-%m-%d'), r['meta']['regularMarketPrice']
        rows[d], bars[d] = c, [c, c, c, c, 0]  # open/high/low unknown until Yahoo fills the bar
    rows = sorted(rows.items())
    now = time.time(); end = r['meta']['currentTradingPeriod']['regular']['end']
    today = datetime.fromtimestamp(now + off, timezone.utc).strftime('%Y-%m-%d')
    if rows[-1][0] >= today and now < end - 7200: rows.pop()  # session still running
    if '=X' in sym: rows = drop_spikes(rows)
    return rows, r['meta'].get('currency', ''), [[d] + [round(x, 4) for x in bars[d][:4]] + [bars[d][4]] for d, _ in rows]

px_name = lambda s: re.sub(r'[^A-Za-z0-9.-]', '_', s)  # index.html uses the same rule

def main(out):
    groups, fail = [], []
    for name, syms in GROUPS:
        L = []
        for s, label in syms:
            try: rows, cur, bars = chart(s)
            except Exception as e: fail.append(f'{s}: {e}'); continue
            c = [v for _, v in rows]; big, avg = is_big(c)
            L.append({'s': s, 'n': label, 'cur': cur, 'd': rows[-1][0], 'p': round(c[-1], 4),
                      'chg': round((c[-1] / c[-2] - 1) * 100, 2) if len(c) > 1 else None, 'avg20': avg, 'big': big,
                      'h': [[d, round(v, 4)] for d, v in rows]})
            px = pathlib.Path(out).parent / 'px'; px.mkdir(exist_ok=True)
            (px / f'{px_name(s)}.json').write_text(json.dumps(bars, separators=(',', ':')), encoding='utf-8')
        groups.append({'name': name, 'items': L})
    pathlib.Path(out).write_text(json.dumps({'built': datetime.now(timezone.utc).isoformat(timespec='minutes'), 'groups': groups},
                                            ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    for g in groups:
        for i in g['items']: print(f"{i['s']:9} {i['d']} {i['p']:>12} {i['chg']}% avg {i['avg20']} n={len(i['h'])}", 'BIG' if i['big'] else '')
    print('FAILED:', fail)

if __name__ == '__main__':
    flat = [100 * (1.01 if i % 2 else 1) for i in range(30)]
    assert not is_big(flat)[0] and is_big(flat + [flat[-1] * 1.05])[0]
    assert px_name('^GSPC') == '_GSPC' and px_name('KRW=X') == 'KRW_X' and px_name('ITX.MC') == 'ITX.MC'
    assert [v for _, v in drop_spikes([('a', 100), ('b', 97), ('c', 100.2), ('d', 100.3)])] == [100, 100.2, 100.3]
    main(sys.argv[1])
