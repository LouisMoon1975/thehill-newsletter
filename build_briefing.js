const fs = require("fs");
const path = require("path");
const { formatDateKorean, formatDateKoreanFull, formatDateISO, truncate, buildTelegramMessage } = require("./format_newsletter.js");

const ARCHIVE_RETENTION_DAYS = 90;

// 섹션 순서는 날마다 같게 둔다 (탭 위치가 바뀌지 않도록). 목록에 없는 값은 "기타".
const SECTIONS = ["백악관", "의회", "외교·안보", "경제", "선거", "법원"];
const SECTION_EN = { "백악관": "White House", "의회": "Congress", "외교·안보": "World & Security", "경제": "Economy", "선거": "Elections", "법원": "Courts", "기타": "Other" };
// keywords.json 값의 영어 표기. 없는 키워드는 영어판에서 꼬리표를 숨긴다.
const KW_EN = { "관세": "Tariffs", "수출규제": "Export controls", "대중관계": "U.S.-China", "니카라과": "Nicaragua", "스캇 베센트": "Scott Bessent", "트럼프": "Trump", "중간선거": "Midterms", "중국": "China", "베트남": "Vietnam", "이란": "Iran", "중미": "Central America" };

// 입력 (JSON): { today: [3줄], items: [...] } 또는 예전 형식인 items 배열.
// item: { title_ko, description_ko, summary_ko, lead, section, title_en, link, image, category }
// lead: 목록용 한 줄 요약, section: SECTIONS 중 하나, summary_ko: 시트에 여는 상세 요약
function buildHtml(data, pageUrl, dates = [], todayIso = "") {
  const items = Array.isArray(data) ? data : data.items;
  const today = (!Array.isArray(data) && data.today && data.today.length ? data.today : items.slice(0, 3).map((i) => i.lead || i.description_ko)).slice(0, 3);
  const dateStr = formatDateKorean();
  const dateFull = formatDateKoreanFull();
  const ogDescription = escapeHtml(items.slice(0, 3).map((item) => item.title_ko).join(" · "));
  const lead = (it) => escapeHtml(it.lead || it.description_ko || "");
  // 영어판: today_en, items[].lead_en/summary_en 이 있을 때만 KO·EN 전환을 켠다.
  const hasEn = !Array.isArray(data) && Array.isArray(data.today_en) && data.today_en.length > 0 && items.some((i) => i.summary_en);
  const en = (v) => (hasEn ? ` data-en="${escapeHtml(v || "")}"` : "");
  const kwText = (it, sec) => [sec ? it.section : "", it.category].filter(Boolean);
  const kwEn = (it, sec) => [sec ? SECTION_EN[it.section] : "", KW_EN[it.category]].filter(Boolean).join(" · ");
  const kw = (it) => (it.category ? `<span class="kw"${en(KW_EN[it.category])}>${escapeHtml(it.category)}</span>` : "");
  const iso = todayIso || formatDateISO();
  const day = new Date(iso + "T00:00:00");
  const dateKo = `${day.getMonth() + 1}.${day.getDate()} ${"일월화수목금토"[day.getDay()]}`;
  const dateEn = day.toLocaleDateString("en-US", { month: "short", day: "numeric", weekday: "short" });

  const top = items[0];
  const groups = {};
  items.slice(1).forEach((it, k) => {
    const s = SECTIONS.includes(it.section) ? it.section : it.section ? "기타" : "";
    (groups[s] = groups[s] || []).push([it, k + 1]);
  });
  const order = [...SECTIONS, "기타", ""].filter((s) => groups[s]);
  const row = ([it, i], j) => `
        <a class="row" href="${escapeHtml(it.link)}" data-i="${i}">
          <div class="txt">${kw(it)}<h3${en(it.title_en)}>${escapeHtml(it.title_ko)}</h3><p${en(it.lead_en)}>${lead(it)}</p></div>
          ${j === 0 && it.image ? `<img src="${escapeHtml(it.image)}" alt="" loading="lazy">` : ""}
        </a>`;
  const sections = order
    .map((s, n) => `
    <section class="group" id="s-${n}">
      ${s ? `<h2 class="gh"${en(SECTION_EN[s])}>${escapeHtml(s)}</h2>` : ""}
      <div class="list">${groups[s].map(row).join("")}
      </div>
    </section>`)
    .join("");
  const tabs = order.some(Boolean)
    ? `<nav class="tabs" aria-label="섹션">${order.map((s, n) => (s ? `<a href="#s-${n}"${en(SECTION_EN[s])}>${escapeHtml(s)}</a>` : "")).join("")}</nav>`
    : "";
  const sheetData = JSON.stringify(
    items.map((it) => ({ t: it.title_ko, s: it.summary_ko || it.description_ko || "", e: it.title_en || "", u: it.link, m: it.image || "", k: kwText(it, 1).join(" · "), se: it.summary_en || "", ke: kwEn(it, 1) }))
  ).replace(/</g, "\\u003c");

  return `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="#0A2240">
<title>${dateStr} The Hill Briefing</title>
<meta property="og:type" content="article">
<meta property="og:title" content="${dateStr} The Hill Briefing">
<meta property="og:description" content="${ogDescription}">
<meta property="og:url" content="${pageUrl}">
<meta name="twitter:card" content="summary">
<meta name="twitter:title" content="${dateStr} The Hill Briefing">
<meta name="twitter:description" content="${ogDescription}">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Roboto+Slab:wght@500;900${hasEn ? "&family=IBM+Plex+Sans:wght@400;500;600;700" : ""}&display=swap" rel="stylesheet">
<link href="https://cdn.jsdelivr.net/gh/sun-typeface/SUIT@2/fonts/variable/woff2/SUIT-Variable.css" rel="stylesheet">
<style>
  :root { --navy: #0A2240; --red: #CC0000; --ink: #14202E; --mute: #57657A; --line: #E3E6EB; --soft: #F4F6F9; }
  * { box-sizing: border-box; }
  body { margin: 0; background: #fff; color: var(--ink); font-family: "SUIT Variable", SUIT, -apple-system, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif; -webkit-font-smoothing: antialiased; }
  a { color: inherit; text-decoration: none; }

  .band { position: relative; display: flex; align-items: center; gap: 10px; background: var(--navy); padding: 10px 8px 13px 18px; box-shadow: inset 0 -3px var(--red); }
  .band .bg { position: absolute; left: 0; top: 0; width: 100%; height: calc(100% - 3px); object-fit: cover; object-position: center 45%; opacity: 0.15; pointer-events: none; }
  .band .in { position: relative; flex: 1; min-width: 0; }
  .band h1 { font-size: 22px; line-height: 1.2; margin: 0 0 2px; color: #fff; }
  .brand { font-family: 'Roboto Slab', Georgia, serif; font-weight: 900; letter-spacing: -0.01em; }
  .briefing { font-family: 'Roboto Slab', Georgia, serif; font-weight: 500; font-size: 0.8em; opacity: 0.92; }
  .band .dt { font-size: 12.5px; font-weight: 600; color: rgba(255,255,255,0.75); margin-left: 9px; white-space: nowrap; }
  .band p { margin: 0; font-size: 12.5px; letter-spacing: 0.01em; color: rgba(255,255,255,0.8); }
  html[lang=en] body { font-family: "IBM Plex Sans", "SUIT Variable", SUIT, -apple-system, sans-serif; }
  html[lang=en] .sheet .bd > p { line-height: 1.55; }
  .cal { position: relative; flex-shrink: 0; width: 40px; height: 40px; display: grid; place-items: center; border: none; border-radius: 8px; background: rgba(255,255,255,0.16); color: #fff; cursor: pointer; }
  .cal svg { width: 25px; height: 25px; }
  .cal:hover, .cal[aria-expanded=true] { background: rgba(255,255,255,0.3); }
  .share-wrap { position: relative; flex-shrink: 0; }
  .share-btn { width: 40px; height: 40px; padding: 3px; border: none; border-radius: 8px; overflow: hidden; cursor: pointer; background: rgba(255,255,255,0.85); }
  .share-btn img { width: 100%; height: 100%; object-fit: cover; border-radius: 5px; display: block; }
  .ar { border-bottom: 1px solid var(--line); }
  .calbox { max-width: 340px; margin: 0 auto; padding: 10px 18px 16px; }
  .calhd { display: flex; align-items: center; justify-content: space-between; font-size: 14px; font-weight: 800; color: var(--navy); }
  .calhd button { width: 40px; height: 40px; border: none; background: none; font-size: 20px; color: var(--navy); cursor: pointer; }
  .calhd button:disabled { visibility: hidden; }
  .calg { display: grid; grid-template-columns: repeat(7, 1fr); text-align: center; font-size: 13.5px; }
  .calg b { font-size: 11.5px; font-weight: 600; color: var(--mute); padding: 4px 0; }
  .calg span, .calg a { padding: 7px 0; color: #B9BFC8; }
  .calg a { color: var(--navy); font-weight: 700; border-radius: 4px; }
  .calg a:hover { background: var(--soft); }
  .calg a.cur { background: var(--navy); color: #fff; }
  .share-menu { position: absolute; top: calc(100% + 8px); right: 0; z-index: 30; background: #fff; border-radius: 10px; box-shadow: 0 8px 24px rgba(0,0,0,0.2); padding: 6px; min-width: 160px; }
  .share-menu button { display: flex; align-items: center; gap: 10px; width: 100%; border: none; background: none; padding: 9px 10px; border-radius: 6px; cursor: pointer; font: inherit; font-size: 13px; color: var(--ink); text-align: left; }
  .share-menu button:hover { background: var(--soft); }
  .share-menu .dot { width: 20px; height: 20px; border-radius: 50%; flex-shrink: 0; display: flex; align-items: center; justify-content: center; font-size: 11px; font-weight: 700; color: #fff; }
  .share-menu .dot.telegram { background: #29a9eb; }
  .share-menu .dot.zalo { background: #0068ff; }
  .share-menu .dot.copy { background: #6b7280; }
  .share-menu .dot.native { background: var(--navy); }

  .content { max-width: 1120px; margin: 0 auto; padding: 18px 18px 36px; }
  .credit { max-width: 1120px; margin: 0 auto; padding: 20px 18px 40px; border-top: 1px solid var(--line); text-align: center; font-size: 12.5px; color: var(--mute); }
  .kw { display: inline-block; font-size: 12px; font-weight: 700; color: var(--red); letter-spacing: 0.02em; margin-bottom: 5px; }

  .tl { display: flex; align-items: center; justify-content: space-between; margin: -2px 0 10px; }
  .tl h2 { margin: 0; font-size: 12px; font-weight: 800; letter-spacing: 0.12em; text-transform: uppercase; color: var(--red); }
  /* Drawstring(통역 앱) 상담 목업의 남색 세그먼트 버튼 */
  .lang { display: grid; grid-template-columns: 1fr 1fr; border: 1px solid var(--navy); border-radius: 6px; overflow: hidden; }
  .lang button { border: none; background: #fff; padding: 6px 12px; min-width: 44px; font: inherit; font-size: 12.5px; font-weight: 700; letter-spacing: 0.04em; color: var(--navy); cursor: pointer; }
  .lang button[aria-pressed=true] { background: var(--navy); color: #fff; }
  .kw:empty { display: none; }
  .brief { list-style: none; margin: 0 0 22px; padding: 0 0 16px; border-bottom: 1px solid var(--line); }
  .brief li { position: relative; padding: 0 0 8px 16px; font-size: 15.5px; line-height: 1.5; font-weight: 600; }
  .brief li:last-child { padding-bottom: 0; }
  .brief li::before { content: ""; position: absolute; left: 0; top: 0.62em; width: 6px; height: 6px; background: var(--red); }
  .gh { font-size: 13px; font-weight: 800; letter-spacing: 0.08em; color: var(--navy); }

  .top { display: block; margin-bottom: 28px; }
  .top img { width: 100%; aspect-ratio: 16 / 9; object-fit: cover; border-radius: 4px; display: block; margin-bottom: 12px; background: var(--soft); }
  .top h2 { font-size: 23px; line-height: 1.32; font-weight: 800; color: var(--navy); margin: 0 0 8px; letter-spacing: -0.01em; }
  .top p { font-size: 15.5px; line-height: 1.55; color: var(--mute); margin: 0 0 8px; }

  .tabs { position: sticky; top: 0; z-index: 5; display: flex; gap: 22px; overflow-x: auto; scrollbar-width: none; background: #fff; margin: 0 -18px; padding: 0 18px; border-bottom: 1px solid var(--line); }
  .tabs::-webkit-scrollbar { display: none; }
  .tabs a { flex-shrink: 0; font-size: 14.5px; font-weight: 700; color: var(--mute); padding: 12px 0 9px; border-bottom: 2px solid transparent; margin-bottom: -1px; }
  .tabs a:hover { color: var(--navy); }
  .tabs a.on { color: var(--navy); border-bottom-color: var(--red); }

  .group { scroll-margin-top: 58px; padding-top: 18px; }
  .gh { border-top: 2px solid var(--navy); padding-top: 10px; margin: 0; }
  .row { display: flex; gap: 14px; align-items: flex-start; padding: 14px 0; border-bottom: 1px solid var(--line); }
  .row .txt { flex: 1; min-width: 0; }
  .row h3 { font-size: 17px; line-height: 1.38; font-weight: 700; color: var(--navy); margin: 0 0 4px; }
  .row p { font-size: 14px; line-height: 1.5; color: var(--mute); margin: 0; }
  .row img { width: 76px; height: 76px; object-fit: cover; border-radius: 4px; flex-shrink: 0; background: var(--soft); }
  .row:hover h3, .top:hover h2 { text-decoration: underline; text-decoration-thickness: 1px; text-underline-offset: 3px; }

  .sheet { position: fixed; inset: 0; z-index: 50; }
  .sheet .back { position: absolute; inset: 0; background: rgba(10,34,64,0.45); opacity: 0; transition: opacity .3s; }
  .sheet .card { position: absolute; left: 0; right: 0; bottom: 0; max-height: 88dvh; overflow-y: auto; overscroll-behavior: contain; background: #fff; border-radius: 16px 16px 0 0; transform: translateY(100%); transition: transform .34s cubic-bezier(.2,.8,.2,1); }
  .sheet.on .back { opacity: 1; }
  .sheet.on .card { transform: none; }
  .sheet .hd { position: sticky; top: 0; z-index: 1; background: var(--soft); border-bottom: 1px solid var(--line); padding: 22px 52px 14px 20px; touch-action: none; }
  .sheet .grab { position: absolute; top: 8px; left: 50%; width: 40px; height: 4px; margin-left: -20px; border-radius: 2px; background: #C5CBD3; }
  .sheet .hd h2 { font-size: 20px; line-height: 1.35; font-weight: 800; color: var(--navy); margin: 0; }
  .sheet .x { position: absolute; top: 14px; right: 10px; width: 40px; height: 40px; border: none; background: none; font-size: 18px; color: var(--mute); cursor: pointer; }
  .sheet .bd { padding: 18px 20px 28px; }
  .sheet .bd > p { font-size: 16px; line-height: 1.75; margin: 0 0 20px; }
  .src { display: flex; gap: 12px; align-items: center; border-top: 1px solid var(--line); padding-top: 16px; }
  .src img { width: 64px; height: 64px; object-fit: cover; border-radius: 4px; flex-shrink: 0; }
  .src p { font-size: 13px; font-weight: 600; color: var(--mute); margin: 0 0 4px; line-height: 1.4; }
  .src span { font-size: 14px; font-weight: 700; color: var(--red); }

  @media (min-width: 900px) {
    .band { padding: 12px max(16px, calc((100% - 1088px) / 2)) 15px max(24px, calc((100% - 1072px) / 2)); }
    .band h1 { font-size: 26px; }
    .calbox { margin-right: max(8px, calc((100% - 1088px) / 2)); }
    .content { padding: 28px 24px 48px; }
    .brief li { font-size: 16.5px; }
    .top { display: flex; gap: 32px; align-items: center; }
    .top img { width: 56%; flex-shrink: 0; margin: 0; aspect-ratio: 16 / 10; }
    .top h2 { font-size: 28px; }
    .tabs { margin: 0; padding: 0; }
    .list { display: grid; grid-template-columns: 1fr 1fr; column-gap: 40px; }
    .sheet .card { left: 50%; right: auto; width: 680px; margin-left: -340px; }
  }
  @media (prefers-reduced-motion: reduce) { .sheet .back, .sheet .card { transition: none; } }
</style>
</head>
<body>
  <header class="band">
    <img class="bg" src="https://commons.wikimedia.org/wiki/Special:FilePath/White_House.jpg" alt="">
    <div class="in">
      <h1><span class="brand">The Hill</span> <span class="briefing">Briefing</span><span class="dt"${en(dateEn)}>${dateKo}</span></h1>
      <p>U.S. politics, every morning</p>
    </div>
    <button class="cal" id="cal" type="button" aria-label="지난 브리핑" aria-expanded="false" aria-controls="ar"><svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><rect x="5" y="7" width="22" height="20" rx="2.5"/><path d="M5 12.5h22M11 4.5v5M21 4.5v5M10 17h2.5M15 17h2.5M20 17h2.5M10 21.5h2.5M15 21.5h2.5"/></svg></button>
    <div class="share-wrap">
      <button id="share-btn" class="share-btn" type="button" aria-label="이 페이지 공유하기" title="공유하기">
        <img id="share-btn-img" src="${pageUrl}assets/share.gif" alt="공유">
      </button>
      <div id="share-menu" class="share-menu" hidden>
        <button type="button" data-action="telegram"><span class="dot telegram">T</span>Telegram</button>
        <button type="button" data-action="zalo"><span class="dot zalo">Z</span>Zalo</button>
        <button type="button" data-action="copy"><span class="dot copy">🔗</span><span${en("Copy link")}>링크 복사</span></button>
        <button type="button" data-action="native"><span class="dot native">…</span><span${en("More options")}>다른 방법으로 공유</span></button>
      </div>
    </div>
  </header>
  <div class="ar" id="ar" hidden><div class="calbox" id="calbox"></div></div>
  <main class="content">
    <div class="tl"><h2>Today's Top Lines</h2>${hasEn ? `<div class="lang" role="group" aria-label="언어"><button type="button" data-l="ko" aria-pressed="true">KO</button><button type="button" data-l="en" aria-pressed="false">EN</button></div>` : ""}</div>
    <ul class="brief">${today.map((t, k) => `<li${en(hasEn ? data.today_en[k] : "")}>${escapeHtml(t)}</li>`).join("")}</ul>
    <a class="top" href="${escapeHtml(top.link)}" data-i="0">
      ${top.image ? `<img src="${escapeHtml(top.image)}" alt="">` : ""}
      <div>
        <span class="kw"${en(kwEn(top, 1))}>${escapeHtml(kwText(top, 1).join(" · "))}</span>
        <h2${en(top.title_en)}>${escapeHtml(top.title_ko)}</h2>
        <p${en(top.lead_en)}>${lead(top)}</p>
      </div>
    </a>
    ${tabs}${sections}
  </main>
  <footer class="credit">Curated by Louis · © ${(todayIso || formatDateISO()).slice(0, 4)}</footer>

  <script>
    (function () {
      var btn = document.getElementById('share-btn'), img = document.getElementById('share-btn-img'), menu = document.getElementById('share-menu');
      var gif = '${pageUrl}assets/share.gif', still = null, busy = false;
      var l = new Image(); l.crossOrigin = 'anonymous';
      l.onload = function () {
        try { var c = document.createElement('canvas'); c.width = l.naturalWidth; c.height = l.naturalHeight; c.getContext('2d').drawImage(l, 0, 0); still = c.toDataURL(); if (!busy) img.src = still; } catch (e) {}
      };
      l.src = gif;
      function dance(on) { busy = on; img.src = on || !still ? gif : still; }
      btn.addEventListener('mouseenter', function () { if (!busy) img.src = gif; });
      btn.addEventListener('mouseleave', function () { if (!busy && still) img.src = still; });
      function share() {
        dance(true);
        var url = location.href;
        var p = navigator.share ? navigator.share({ title: document.title, url: url })
          : navigator.clipboard ? navigator.clipboard.writeText(url).then(function () { btn.title = '링크 복사됨!'; return new Promise(function (r) { setTimeout(r, 1500); }); })
          : Promise.resolve();
        p.catch(function () {}).then(function () { btn.title = '공유하기'; dance(false); });
      }
      btn.addEventListener('click', function (e) {
        e.stopPropagation();
        if (matchMedia('(max-width: 640px)').matches) return share();
        menu.hidden = !menu.hidden; dance(!menu.hidden);
      });
      document.addEventListener('click', function (e) { if (!menu.hidden && !menu.contains(e.target)) { menu.hidden = true; dance(false); } });
      menu.addEventListener('click', function (e) {
        var b = e.target.closest('button[data-action]'); if (!b) return;
        e.stopPropagation(); menu.hidden = true;
        var url = location.href, a = b.dataset.action;
        if (a === 'telegram') window.open('https://t.me/share/url?url=' + encodeURIComponent(url) + '&text=' + encodeURIComponent(document.title), '_blank');
        else if (a === 'zalo') window.open('https://zalo.me/share?u=' + encodeURIComponent(url), '_blank');
        else if (a === 'native') return share();
        else if (navigator.clipboard) navigator.clipboard.writeText(url);
        setTimeout(function () { dance(false); }, 1500);
      });

      var A = ${JSON.stringify(dates)}, cur = '${todayIso}', base = '${pageUrl}archive/';
      var cal = document.getElementById('cal'), ar = document.getElementById('ar'), box = document.getElementById('calbox');
      var have = {}; A.forEach(function (d) { have[d] = 1; });
      var months = A.map(function (d) { return d.slice(0, 7); }).filter(function (m, i, a) { return a.indexOf(m) === i; }).sort().reverse();
      var mi = 0;
      function draw() {
        var ym = months[mi], y = +ym.slice(0, 4), m = +ym.slice(5, 7), first = new Date(y, m - 1, 1).getDay(), n = new Date(y, m, 0).getDate();
        var h = '<div class="calhd"><button type="button" data-d="1" aria-label="이전 달"' + (mi < months.length - 1 ? '' : ' disabled') + '>‹</button>' + (window.LANG === 'en' ? new Date(y, m - 1, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' }) : y + '년 ' + m + '월') + '<button type="button" data-d="-1" aria-label="다음 달"' + (mi > 0 ? '' : ' disabled') + '>›</button></div><div class="calg">';
        (window.LANG === 'en' ? 'SMTWTFS' : '일월화수목금토').split('').forEach(function (w) { h += '<b>' + w + '</b>'; });
        for (var i = 0; i < first; i++) h += '<span></span>';
        for (var d = 1; d <= n; d++) {
          var iso = ym + '-' + (d < 10 ? '0' : '') + d;
          h += have[iso] ? '<a href="' + base + iso + '.html"' + (iso === cur ? ' class="cur" aria-current="date"' : '') + '>' + d + '</a>' : '<span>' + d + '</span>';
        }
        box.innerHTML = h + '</div>';
      }
      box.addEventListener('click', function (e) { var b = e.target.closest('button[data-d]'); if (b) { mi += +b.dataset.d; draw(); } });
      cal.addEventListener('click', function () {
        var on = ar.hidden;
        if (on && months.length) { mi = Math.max(0, months.indexOf(cur.slice(0, 7))); draw(); }
        ar.hidden = !on; cal.setAttribute('aria-expanded', on);
      });

      var tabs = [].slice.call(document.querySelectorAll('.tabs a'));
      if (tabs.length && window.IntersectionObserver) {
        var io = new IntersectionObserver(function (es) {
          es.forEach(function (e) { if (e.isIntersecting) tabs.forEach(function (a) { a.classList.toggle('on', a.getAttribute('href') === '#' + e.target.id); }); });
        }, { rootMargin: '-60px 0px -60% 0px' });
        tabs.forEach(function (a) { var g = document.querySelector(a.getAttribute('href')); if (g) io.observe(g); });
      }
    })();
  </script>
  <div id="sheet" class="sheet" hidden>
    <div class="back"></div>
    <div class="card" role="dialog" aria-modal="true" aria-labelledby="sh-t">
      <div class="hd"><span class="grab"></span><span class="kw" id="sh-k"></span><h2 id="sh-t"></h2><button class="x" type="button" aria-label="닫기">✕</button></div>
      <div class="bd">
        <p id="sh-s"></p>
        <a class="src" id="sh-u" target="_blank" rel="noopener"><img id="sh-m" alt=""><div><p id="sh-e"></p><span${en("Read the original →")}>원문 기사 보기 →</span></div></a>
      </div>
    </div>
  </div>
  <script>
    (function () {
      var D = ${sheetData};
      var sh = document.getElementById('sheet'), card = sh.querySelector('.card'), hd = sh.querySelector('.hd');
      function $(id) { return document.getElementById(id); }
      function open(i) {
        var d = D[i];
        var E = window.LANG === 'en'; $('sh-k').textContent = E ? d.ke : d.k; $('sh-t').textContent = E ? d.e : d.t; $('sh-s').textContent = E && d.se ? d.se : d.s; $('sh-e').textContent = E ? '' : d.e;
        $('sh-u').href = d.u; $('sh-m').hidden = !d.m; if (d.m) $('sh-m').src = d.m;
        sh.hidden = false; card.scrollTop = 0; card.style.transform = '';
        document.documentElement.style.overflow = 'hidden';
        requestAnimationFrame(function () { requestAnimationFrame(function () { sh.classList.add('on'); }); });
        history.pushState({ sheet: 1 }, '');
      }
      function shut() {
        if (sh.hidden) return;
        sh.classList.remove('on'); card.style.transform = '';
        document.documentElement.style.overflow = '';
        setTimeout(function () { if (!sh.classList.contains('on')) sh.hidden = true; }, 340);
      }
      function close() { if (history.state && history.state.sheet) history.back(); else shut(); }
      window.addEventListener('popstate', shut);
      document.querySelectorAll('[data-i]').forEach(function (a) {
        a.addEventListener('click', function (e) { e.preventDefault(); open(+a.dataset.i); });
      });
      sh.querySelector('.back').addEventListener('click', close);
      sh.querySelector('.x').addEventListener('click', close);
      document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !sh.hidden) close(); });
      var y0 = null, t0 = 0, dy = 0;
      hd.addEventListener('pointerdown', function (e) { if (e.target.closest('.x')) return; y0 = e.clientY; t0 = Date.now(); dy = 0; card.style.transition = 'none'; hd.setPointerCapture(e.pointerId); });
      hd.addEventListener('pointermove', function (e) { if (y0 === null) return; dy = Math.max(0, e.clientY - y0); card.style.transform = 'translateY(' + dy + 'px)'; });
      function up() {
        if (y0 === null) return;
        y0 = null; card.style.transition = '';
        if (dy > 90 || dy / (Date.now() - t0) > 0.6) close(); else card.style.transform = '';
      }
      hd.addEventListener('pointerup', up); hd.addEventListener('pointercancel', up);

      var L = document.querySelector('.lang');
      function setLang(l) {
        window.LANG = l; document.documentElement.lang = l;
        document.querySelectorAll('[data-en]').forEach(function (el) {
          if (el.dataset.ko === undefined) el.dataset.ko = el.textContent;
          el.textContent = l === 'en' ? el.dataset.en : el.dataset.ko;
        });
        L.querySelectorAll('button').forEach(function (b) { b.setAttribute('aria-pressed', b.dataset.l === l); });
        try { localStorage.hillLang = l; } catch (e) {}
      }
      if (L) {
        L.addEventListener('click', function (e) { var b = e.target.closest('button[data-l]'); if (b) setLang(b.dataset.l); });
        try { if (localStorage.hillLang === 'en') setLang('en'); } catch (e) {}
      }
    })();
  </script>
</body>
</html>`;
}

function buildArchiveIndexHtml(isoDates) {
  const items = isoDates
    .map((d) => `<li><a href="${d}.html">${d}</a></li>`)
    .join("\n");

  return `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>The Hill Briefing 지난 기록</title>
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif; max-width: 480px; margin: 0 auto; padding: 24px 16px 60px; background: #fff; color: #14202E; border-top: 3px solid #CC0000; }
  h1 { font-size: 20px; }
  ul { list-style: none; padding: 0; }
  li { background: #F4F6F9; border-radius: 6px; margin-bottom: 8px; }
  li a { display: block; padding: 14px 16px; color: #1a1a1a; text-decoration: none; }
  a.back { color: #0A2240; font-weight: 700; font-size: 14px; }
</style>
</head>
<body>
  <h1>📚 지난 브리핑 (최근 ${ARCHIVE_RETENTION_DAYS}일)</h1>
  <p><a class="back" href="../">← 오늘 브리핑으로</a></p>
  <ul>
${items}
  </ul>
</body>
</html>`;
}

function pruneAndListArchive(archiveDir, todayIso) {
  fs.mkdirSync(archiveDir, { recursive: true });
  const cutoff = new Date(todayIso + "T00:00:00Z");
  cutoff.setUTCDate(cutoff.getUTCDate() - ARCHIVE_RETENTION_DAYS);

  const dates = fs
    .readdirSync(archiveDir)
    .filter((f) => /^\d{4}-\d{2}-\d{2}\.html$/.test(f))
    .map((f) => f.replace(".html", ""));

  const kept = [];
  for (const iso of dates) {
    if (new Date(iso + "T00:00:00Z") < cutoff) {
      fs.unlinkSync(path.join(archiveDir, iso + ".html"));
    } else {
      kept.push(iso);
    }
  }
  if (!kept.includes(todayIso)) kept.push(todayIso);
  return kept.sort().reverse();
}

function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[c]));
}

function main() {
  const inputPath = process.argv[2];
  const pageUrl = process.argv[3];
  if (!inputPath || !pageUrl) {
    console.error("사용법: node build_briefing.js <selected.json> <page_url>");
    process.exit(1);
  }

  const data = JSON.parse(fs.readFileSync(inputPath, "utf8"));
  const items = Array.isArray(data) ? data : data.items;

  const docsDir = path.join(__dirname, "docs");
  const archiveDir = path.join(docsDir, "archive");
  fs.mkdirSync(docsDir, { recursive: true });

  const todayIso = formatDateISO();
  const keptDates = pruneAndListArchive(archiveDir, todayIso);
  const html = buildHtml(data, pageUrl, keptDates, todayIso);
  fs.writeFileSync(path.join(docsDir, "index.html"), html, "utf8");
  fs.writeFileSync(path.join(archiveDir, `${todayIso}.html`), html, "utf8");
  fs.writeFileSync(path.join(archiveDir, "index.html"), buildArchiveIndexHtml(keptDates), "utf8");

  const telegramText = buildTelegramMessage(items, pageUrl);
  fs.writeFileSync(path.join(__dirname, "telegram_message.txt"), telegramText, "utf8");

  console.log(`docs/index.html, docs/archive/${todayIso}.html, telegram_message.txt 생성 완료 (보관 ${keptDates.length}일치)`);
}

main();
