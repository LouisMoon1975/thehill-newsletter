"""Collector: RSS -> keep only articles whose link opens -> the JSON path given as the only argument.
Runs daily in GitHub Actions (.github/workflows/hemline-collect.yml) during the source trial.
Optional second argument: path for article text (first 4,000 characters per kept link; some sites put a few hundred characters of link lists first). The workflow encrypts
that file before committing, because the repo is public and the text belongs to the publishers."""
import json, re, sys, html, pathlib, urllib.request, urllib.parse, xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor

UA = 'Mozilla/5.0 (compatible; HemlineHerald-collector/0.1)'
FEEDS = {
    'trade':    ['https://www.whitehouse.gov/presidential-actions/feed/', 'https://ustr.gov/rss.xml',
                 'https://www.cnbc.com/id/20910258/device/rss/rss.html', 'https://www.freightwaves.com/news/feed', 'https://theloadstar.com/feed/',
                 'https://thehill.com/news/feed/', 'https://www.supplychaindive.com/feeds/news/'],  # The Hill pages 403; Fashion/Retail Dive, SupplyChainBrain, CBP 403; JOC paywalled
    'sourcing': ['https://www.just-style.com/feed/', 'https://www.thedailystar.net/business/rss.xml', 'https://www.tbsnews.net/rss.xml',
                 # Textile Today dropped: article text loads by script (105 chars of page text), so it can't be read or checked
                 'https://apparelresources.com/feed/',
                 'https://www.thehindubusinessline.com/economy/feeder/default.rss', 'https://www.business-standard.com/rss/economy-102.rss',
                 'https://economynext.com/feed/', 'https://www.dawn.com/feeds/business', 'https://www.brecorder.com/feeds/latest-news',
                 'https://en.antaranews.com/rss/news.xml',
                 # Cambodia: Khmer Times 403, Cambodianess 404; no working feed yet
                 # Central America (AMERICAS tag); Tico Times, La Prensa Grafica, CentralAmericaData refuse bots (403), La Prensa HN 404
                 'https://nearshoreamericas.com/feed/', 'https://www.prensalibre.com/feed/', 'https://www.elsalvador.com/feed/'],
    'vietnam':  ['https://e.vnexpress.net/rss/business.rss', 'https://e.vnexpress.net/rss/news.rss'],
    'fed':      ['https://www.federalreserve.gov/feeds/press_all.xml'],
    'bigtech':  ['https://www.cnbc.com/id/19854910/device/rss/rss.html', 'https://techcrunch.com/feed/'],
}
KEYS = {
    'trade': r'tariff|trade|export|import|customs|ustr|lutnick|commerce|section 301|de minimis',
    # topic word required; a country name alone let in cricket and dividends. Country fit is judged at the writing step.
    'sourcing': r'garment|apparel|textile|knitwear|\brmg\b|factor(y|ies)|sourcing|wage|tariff|export|import|nearshor|maquila|textil|vestuario|confecci|arancel|salario m[ií]nimo|exportaci',
    'vietnam': r'.', 'fed': r'.',
    'bigtech': r'nvidia|microsoft|apple|google|alphabet|amazon|meta|tesla|spacex|anthropic|openai|xai\b|tsmc|broadcom|asml|chip|ai\b',
}
PAYWALL = re.compile(r'subscribe to (continue|read)|already a subscriber|create a free account to|unlock access to premium content|premium-article-content-locked|class="[^"]*paywall-block', re.I)
SPONSORED = re.compile(r'/(sponsored|partner-content|brandvoice|paid-post)/', re.I)
AMERICAS = ('nearshoreamericas.com', 'prensalibre.com', 'elsalvador.com')
host = lambda u: urllib.parse.urlsplit(u).netloc.lower().removeprefix('www.')

def get(url, n=4000000):
    r = urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': UA}), timeout=20)
    return r.status, r.geturl(), r.read(n).decode('utf-8', 'replace')

def feed(url):
    try:
        _, _, x = get(url, 12000000)  # Prensa Libre's feed carries full articles (over 3 MB)
        root = ET.fromstring(x.lstrip().encode('utf-8'))  # Apparel Resources sends whitespace before <?xml
    except Exception as e:
        print('FEED FAIL', url, e); return []
    out = []
    A = '{http://www.w3.org/2005/Atom}'
    for e in root.iter(A + 'entry'):
        l = e.find(A + 'link')
        out.append({'title': html.unescape((e.findtext(A + 'title') or '').strip()), 'url': l.get('href') if l is not None else '',
                    'date': e.findtext(A + 'updated') or '', 'feed': url})
    for it in root.iter('item'):
        # Daily Star puts an <a> tag inside <title>, so read all inner text, and resolve relative links
        t = ''.join(it.find('title').itertext()).strip() if it.find('title') is not None else ''
        l = urllib.parse.urljoin(url, ''.join(it.find('link').itertext()).strip()) if it.find('link') is not None else ''
        if t and l: out.append({'title': html.unescape(t), 'url': l, 'date': it.findtext('pubDate') or '', 'feed': url})
    print('FEED', len(out), url)
    return out

def meta(h, prop):
    m = re.search(r'<meta[^>]+(?:property|name)=["\']%s["\'][^>]+content=["\']([^"\']*)' % prop, h, re.I) or \
        re.search(r'<meta[^>]+content=["\']([^"\']*)["\'][^>]+(?:property|name)=["\']%s["\']' % prop, h, re.I)
    return html.unescape(m.group(1)).strip() if m else ''

def opens(item):
    """Link-open rule: 200, not a paywall/login page, enough paragraph text."""
    if item['feed'] == 'federalregister.gov':  # automated page requests get the 'unblock' page; the API record is the source
        item.update(ok=1, dek=item.pop('abstract', '') or '', site='Federal Register'); return item
    if SPONSORED.search(item['url']): item['why'] = 'sponsored'; return item
    try:
        st, final, h = get(item['url'])
    except Exception as e:
        item['why'] = f'fail {type(e).__name__}'; return item
    paras = [re.sub(r'\s+', ' ', html.unescape(re.sub(r'<[^>]+>', '', p))).strip() for p in re.findall(r'<p[^>]*>(.*?)</p>', h, re.S | re.I)]
    # for the saved text: drop site menus (header/nav/script blocks), then keep sentence-like paragraphs
    m = re.search(r'<article\b.*</article>', h, re.S | re.I)  # the story itself, when the site marks it
    body = re.sub(r'<(header|nav|script|style|footer|aside|form)\b.*?</\1>', ' ', m.group(0) if m else h, flags=re.S | re.I)
    body = [re.sub(r'\s+', ' ', html.unescape(re.sub(r'<[^>]+>', '', p))).strip() for p in re.findall(r'<p[^>]*>(.*?)</p>', body, re.S | re.I)]
    text = ' '.join(paras)
    if host(final) != host(item['url']): item['why'] = f'redirected to {host(final)}'
    elif SPONSORED.search(final): item['why'] = 'sponsored'
    elif st != 200: item['why'] = f'status {st}'
    elif PAYWALL.search(h): item['why'] = 'paywall'
    elif len(text) < 800: item['why'] = f'short {len(text)}'
    else:
        item.update(ok=1, url=final, region='Americas' if host(final).endswith(AMERICAS) else None, dek=meta(h, 'og:description') or meta(h, 'description'),
                    site=meta(h, 'og:site_name'), img=meta(h, 'og:image'),
                    body=' '.join(p for p in body if len(p) > 80 and '. ' in p + ' ')[:4000])  # short or period-less <p> are menus and captions
    return item

def fedreg():
    u = ('https://www.federalregister.gov/api/v1/documents.json?per_page=20&order=newest'
         '&conditions[term]=tariff%20OR%20apparel%20OR%20textile%20OR%20%22forced%20labor%22')
    try: docs = json.loads(get(u)[2])['results']
    except Exception as e: print('FEDREG FAIL', e); return []
    print('FEDREG', len(docs))
    return [{'title': d['title'], 'url': d['html_url'], 'date': d['publication_date'], 'feed': 'federalregister.gov',
             'agency': ', '.join(a.get('name', '') for a in d.get('agencies', [])), 'abstract': d.get('abstract')} for d in docs]

# Video candidates for the writing step to pair with a story (only when it is clearly the same news). Channel RSS needs no key.
CHANNELS = {'CNBC Television': 'UCrp_UI8XtuYfpiqluWLD7Lw', 'Bloomberg Television': 'UCIALMKvObZNtJ6AmdCLP7Lg', 'Yahoo Finance': 'UCEAZeUIeJs0IjQiqTCdVSIg',
            'Reuters': 'UChqUTb7kYRX8-EiaN3XFrSQ', 'Wall Street Journal': 'UCK7tptUDHh-RYDsdxO1-5QQ', 'Fox Business': 'UCCXoCcu9Rp7NPbTzIvogpZg'}

def video(v):
    """Watch page gives length and whether other sites may embed it. If YouTube blocks the page, keep the video without a length."""
    try:
        h = get('https://www.youtube.com/watch?v=' + v['id'], 3000000)[2]
        m = re.search(r'"lengthSeconds":"(\d+)"', h)
        if '"playableInEmbed":false' in h: v['why'] = 'no embed'
        elif m:
            n = int(m.group(1)); v['len'] = f'{n // 60}:{n % 60:02d}'
            if not 60 <= n <= 600: v['why'] = f'{n}s'
    except Exception as e: v['note'] = 'length unknown'
    return v

def videos():
    import datetime as dt
    since, out = dt.datetime.now(dt.timezone.utc) - dt.timedelta(hours=30), []
    for name, cid in CHANNELS.items():
        for e in feed('https://www.youtube.com/feeds/videos.xml?channel_id=' + cid)[:15]:
            if '/shorts/' in e['url'] or not e['date'] or dt.datetime.fromisoformat(e['date']) < since: continue
            out.append({'id': urllib.parse.parse_qs(urllib.parse.urlsplit(e['url']).query).get('v', [''])[0], 'title': e['title'], 'ch': name, 'date': e['date']})
    with ThreadPoolExecutor(8) as ex: out = list(ex.map(video, [v for v in out if v['id']]))
    print('video kept', sum(1 for v in out if 'why' not in v), 'of', len(out), '| dropped:', [v['why'] for v in out if 'why' in v])
    return [v for v in out if 'why' not in v]

def main(out, bodies=None):
    res = {}
    for sec, urls in FEEDS.items():
        pool = [i for u in urls for i in feed(u)] + (fedreg() if sec == 'trade' else [])
        cap, per, cand = (4, 40) if sec == 'sourcing' else (99, 24), {}, []  # sourcing: max 4 per outlet so one country can't fill the list
        for i in pool:
            if re.search(KEYS[sec], i['title'], re.I) and per.get(i['feed'], 0) < cap[0]:
                per[i['feed']] = per.get(i['feed'], 0) + 1; cand.append(i)
        cand = cand[:cap[1]]
        with ThreadPoolExecutor(8) as ex: checked = list(ex.map(opens, cand))
        res[sec] = checked
        print(sec, 'kept', sum(1 for c in checked if c.get('ok')), 'of', len(checked),
              '| dropped:', [c['why'] for c in checked if not c.get('ok')])
    res['video'] = videos()
    text = {c['url']: c.pop('body') for v in res.values() for c in v if 'body' in c}  # never left in the public file
    pathlib.Path(out).write_text(json.dumps(res, ensure_ascii=False, indent=1), encoding='utf-8')
    if bodies: pathlib.Path(bodies).write_text(json.dumps(text, ensure_ascii=False), encoding='utf-8')

if __name__ == '__main__':
    main(*sys.argv[1:3])
