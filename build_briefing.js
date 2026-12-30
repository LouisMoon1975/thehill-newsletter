const fs = require("fs");
const path = require("path");
const { formatDateKorean, formatDateKoreanFull, formatDateISO, truncate, buildTelegramMessage } = require("./format_newsletter.js");

const ARCHIVE_RETENTION_DAYS = 90;

// 섹션 순서는 날마다 같게 둔다 (탭 위치가 바뀌지 않도록). 목록에 없는 값은 "기타".
const SECTIONS = ["백악관", "의회", "외교·안보", "경제", "선거", "법원"];

// 입력 (JSON): { today: [3줄], items: [...] } 또는 예전 형식인 items 배열.
// item: { title_ko, description_ko, summary_ko, lead, section, title_en, link, image, category }
// lead: 목록용 한 줄 요약, section: SECTIONS 중 하나, summary_ko: 시트에 여는 상세 요약
function buildHtml(data, pageUrl) {
  const items = Array.isArray(data) ? data : data.items;
  const today = (!Array.isArray(data) && data.today && data.today.length ? data.today : items.slice(0, 3).map((i) => i.lead || i.description_ko)).slice(0, 3);
  const dateStr = formatDateKorean();
  const dateFull = formatDateKoreanFull();
  const ogDescription = escapeHtml(items.slice(0, 3).map((item) => item.title_ko).join(" · "));
  const lead = (it) => escapeHtml(it.lead || it.description_ko || "");
  const kw = (it) => (it.category ? `<span class="kw">${escapeHtml(it.category)}</span>` : "");

  const top = items[0];
  const groups = {};
  items.slice(1).forEach((it, k) => {
    const s = SECTIONS.includes(it.section) ? it.section : it.section ? "기타" : "";
    (groups[s] = groups[s] || []).push([it, k + 1]);
  });
  const order = [...SECTIONS, "기타", ""].filter((s) => groups[s]);
  const row = ([it, i]) => `
        <a class="row" href="${escapeHtml(it.link)}" data-i="${i}">
          <div class="txt">${kw(it)}<h3>${escapeHtml(it.title_ko)}</h3><p>${lead(it)}</p></div>
          ${it.image ? `<img src="${escapeHtml(it.image)}" alt="" loading="lazy">` : ""}
        </a>`;
  const sections = order
    .map((s, n) => `
    <section class="group" id="s-${n}">
      ${s ? `<h2 class="gh">${escapeHtml(s)}</h2>` : ""}
      <div class="list">${groups[s].map(row).join("")}
      </div>
    </section>`)
    .join("");
  const tabs = order.some(Boolean)
    ? `<nav class="tabs" aria-label="섹션">${order.map((s, n) => (s ? `<a href="#s-${n}">${escapeHtml(s)}</a>` : "")).join("")}</nav>`
    : "";
  const sheetData = JSON.stringify(
    items.map((it) => ({ t: it.title_ko, s: it.summary_ko || it.description_ko || "", e: it.title_en || "", u: it.link, m: it.image || "", k: [it.section, it.category].filter(Boolean).join(" · ") }))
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
<link href="https://fonts.googleapis.com/css2?family=Roboto+Slab:wght@900&display=swap" rel="stylesheet">
<link href="https://cdn.jsdelivr.net/gh/sun-typeface/SUIT@2/fonts/variable/woff2/SUIT-Variable.css" rel="stylesheet">
<style>
  :root { --navy: #0A2240; --red: #CC0000; --ink: #14202E; --mute: #57657A; --line: #E3E6EB; --soft: #F4F6F9; }
  * { box-sizing: border-box; }
  body { margin: 0; background: #fff; color: var(--ink); font-family: "SUIT Variable", SUIT, -apple-system, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif; -webkit-font-smoothing: antialiased; }
  a { color: inherit; text-decoration: none; }

  .topbar { position: relative; background: var(--navy); padding: 14px 16px 17px; box-shadow: inset 0 -3px var(--red); }
  .topbar-bg-clip { position: absolute; inset: 0 0 3px; overflow: hidden; z-index: 0; }
  .topbar-bgimg { position: absolute; top: 0; height: 100%; object-fit: cover; opacity: 0.16; transform: scale(1.7); }
  .topbar-bgimg:nth-child(1) { left: 2%; width: 18%; transform-origin: 30% center; }
  .topbar-bgimg:nth-child(2) { left: 41%; width: 18%; transform-origin: 50% 30%; }
  .topbar-bgimg:nth-child(3) { left: 80%; width: 18%; transform-origin: 50% center; }
  .topbar-inner { position: relative; z-index: 1; max-width: 1120px; margin: 0 auto; display: flex; justify-content: space-between; align-items: center; gap: 16px; flex-wrap: wrap; }
  .topbar-left h1 { font-size: 24px; margin: 0 0 4px; color: #fff; }
  .topbar-left .brand { font-family: 'Roboto Slab', Georgia, serif; font-weight: 900; letter-spacing: -0.01em; }
  .topbar-left .briefing { font-weight: 500; font-size: 0.8em; opacity: 0.9; }
  .topbar-left p { margin: 0; font-size: 13.5px; color: rgba(255,255,255,0.82); }
  .topbar-right { text-align: right; font-size: 13px; color: rgba(255,255,255,0.85); line-height: 1.6; }
  .topbar-right p { margin: 0; }
  .topbar-right a { color: #fff; text-decoration: underline; text-underline-offset: 3px; }
  .topbar-right-group { display: flex; align-items: center; gap: 12px; }
  .share-wrap { position: relative; flex-shrink: 0; }
  .share-btn { width: 48px; height: 48px; padding: 3px; border: none; border-radius: 8px; overflow: hidden; cursor: pointer; background: rgba(255,255,255,0.85); }
  .share-btn img { width: 100%; height: 100%; object-fit: cover; border-radius: 5px; display: block; }
  .share-menu { position: absolute; top: calc(100% + 8px); right: 0; z-index: 30; background: #fff; border-radius: 10px; box-shadow: 0 8px 24px rgba(0,0,0,0.2); padding: 6px; min-width: 160px; }
  .share-menu button { display: flex; align-items: center; gap: 10px; width: 100%; border: none; background: none; padding: 9px 10px; border-radius: 6px; cursor: pointer; font: inherit; font-size: 13px; color: var(--ink); text-align: left; }
  .share-menu button:hover { background: var(--soft); }
  .share-menu .dot { width: 20px; height: 20px; border-radius: 50%; flex-shrink: 0; display: flex; align-items: center; justify-content: center; font-size: 11px; font-weight: 700; color: #fff; }
  .share-menu .dot.telegram { background: #29a9eb; }
  .share-menu .dot.zalo { background: #0068ff; }
  .share-menu .dot.copy { background: #6b7280; }
  .share-menu .dot.native { background: var(--navy); }

  .content { max-width: 1120px; margin: 0 auto; padding: 18px 18px 64px; }
  .kw { display: inline-block; font-size: 12px; font-weight: 700; color: var(--red); letter-spacing: 0.02em; margin-bottom: 5px; }

  .today { border-top: 2px solid var(--navy); padding-top: 12px; margin-bottom: 26px; }
  .today h2, .gh { font-size: 13px; font-weight: 800; letter-spacing: 0.08em; color: var(--navy); margin: 0 0 10px; }
  .today ol { margin: 0; padding: 0; list-style: none; counter-reset: t; }
  .today li { counter-increment: t; position: relative; padding: 0 0 10px 26px; font-size: 15.5px; line-height: 1.5; font-weight: 600; }
  .today li::before { content: counter(t); position: absolute; left: 0; top: 1px; font-family: 'Roboto Slab', Georgia, serif; font-weight: 900; color: var(--red); }

  .top { display: block; margin-bottom: 28px; }
  .top img { width: 100%; aspect-ratio: 16 / 9; object-fit: cover; border-radius: 4px; display: block; margin-bottom: 12px; background: var(--soft); }
  .top h2 { font-size: 23px; line-height: 1.32; font-weight: 800; color: var(--navy); margin: 0 0 8px; letter-spacing: -0.01em; }
  .top p { font-size: 15.5px; line-height: 1.55; color: var(--mute); margin: 0 0 8px; }
  .more { font-size: 13.5px; font-weight: 700; color: var(--red); }

  .tabs { position: sticky; top: 0; z-index: 5; display: flex; gap: 6px; overflow-x: auto; scrollbar-width: none; background: #fff; margin: 0 -18px 6px; padding: 10px 18px; border-bottom: 1px solid var(--line); }
  .tabs::-webkit-scrollbar { display: none; }
  .tabs a { flex-shrink: 0; font-size: 13.5px; font-weight: 700; color: var(--navy); border: 1px solid var(--line); border-radius: 999px; padding: 6px 13px; }
  .tabs a:active, .tabs a:hover { border-color: var(--navy); }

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
    .topbar { padding: 18px 24px 21px; }
    .topbar-left h1 { font-size: 28px; }
    .content { padding: 28px 24px 80px; }
    .lead-area { display: grid; grid-template-columns: 1.5fr 1fr; gap: 40px; align-items: start; margin-bottom: 8px; }
    .top img { aspect-ratio: 2 / 1; }
    .top h2 { font-size: 28px; }
    .today li { font-size: 16px; padding-bottom: 14px; }
    .tabs { margin: 0 0 6px; padding: 10px 0; }
    .list { display: grid; grid-template-columns: 1fr 1fr; column-gap: 40px; }
    .sheet .card { left: 50%; right: auto; width: 680px; margin-left: -340px; }
  }
  @media (prefers-reduced-motion: reduce) { .sheet .back, .sheet .card { transition: none; } }
</style>
</head>
<body>
  <div class="topbar">
    <div class="topbar-bg-clip">
      <img class="topbar-bgimg" src="https://commons.wikimedia.org/wiki/Special:FilePath/White_House.jpg" alt="">
      <img class="topbar-bgimg" src="https://commons.wikimedia.org/wiki/Special:FilePath/United_States_Capitol_west_front_edit2.jpg" alt="">
      <img class="topbar-bgimg" src="https://commons.wikimedia.org/wiki/Special:FilePath/Wall_Street_sign.jpg" alt="">
    </div>
    <div class="topbar-inner">
      <div class="topbar-left">
        <h1><span class="brand">The Hill</span> <span class="briefing">Briefing</span></h1>
        <p>${dateFull} · thehill.com 요약 ${items.length}건</p>
      </div>
      <div class="topbar-right-group">
        <div class="topbar-right">
          <p>매일 아침 업데이트</p>
          <a href="archive/">지난 브리핑 보기</a>
        </div>
        <div class="share-wrap">
          <button id="share-btn" class="share-btn" type="button" aria-label="이 페이지 공유하기" title="공유하기">
            <img id="share-btn-img" src="${pageUrl}assets/share.gif" alt="공유">
          </button>
          <div id="share-menu" class="share-menu" hidden>
            <button type="button" data-action="telegram"><span class="dot telegram">T</span>Telegram</button>
            <button type="button" data-action="zalo"><span class="dot zalo">Z</span>Zalo</button>
            <button type="button" data-action="copy"><span class="dot copy">🔗</span>링크 복사</button>
            <button type="button" data-action="native"><span class="dot native">…</span>다른 방법으로 공유</button>
          </div>
        </div>
      </div>
    </div>
  </div>
  <script>
    (function () {
      var btn = document.getElementById('share-btn');
      var img = document.getElementById('share-btn-img');
      var gifSrc = '${pageUrl}assets/share.gif';
      var staticSrc = null;

      var loader = new Image();
      loader.crossOrigin = 'anonymous';
      loader.onload = function () {
        try {
          var canvas = document.createElement('canvas');
          canvas.width = loader.naturalWidth;
          canvas.height = loader.naturalHeight;
          canvas.getContext('2d').drawImage(loader, 0, 0);
          staticSrc = canvas.toDataURL();
          img.src = staticSrc;
        } catch (e) {}
      };
      loader.src = gifSrc;

      btn.addEventListener('mouseenter', function () { img.src = gifSrc; });
      btn.addEventListener('mouseleave', function () { if (staticSrc) img.src = staticSrc; });

      var menu = document.getElementById('share-menu');

      btn.addEventListener('click', function (e) {
        e.stopPropagation();
        var isMobile = window.matchMedia('(max-width: 640px)').matches;
        if (isMobile) {
          var shareUrl = location.href;
          if (navigator.share) {
            navigator.share({ title: document.title, url: shareUrl }).catch(function () {});
          } else if (navigator.clipboard) {
            navigator.clipboard.writeText(shareUrl).then(function () {
              btn.title = '링크 복사됨!';
              setTimeout(function () { btn.title = '공유하기'; }, 1500);
            });
          }
          return;
        }
        menu.hidden = !menu.hidden;
      });

      document.addEventListener('click', function (e) {
        if (!menu.hidden && !menu.contains(e.target) && e.target !== btn) {
          menu.hidden = true;
        }
      });

      menu.addEventListener('click', function (e) {
        var actionBtn = e.target.closest('button[data-action]');
        if (!actionBtn) return;
        var shareUrl = location.href;
        var action = actionBtn.getAttribute('data-action');

        if (action === 'telegram') {
          window.open('https://t.me/share/url?url=' + encodeURIComponent(shareUrl) + '&text=' + encodeURIComponent(document.title), '_blank');
        } else if (action === 'zalo') {
          window.open('https://zalo.me/share?u=' + encodeURIComponent(shareUrl), '_blank');
        } else if (action === 'copy') {
          if (navigator.clipboard) {
            navigator.clipboard.writeText(shareUrl).then(function () {
              actionBtn.lastChild.textContent = '복사됨!';
              setTimeout(function () { actionBtn.lastChild.textContent = '링크 복사'; }, 1500);
            });
          }
        } else if (action === 'native') {
          if (navigator.share) {
            navigator.share({ title: document.title, url: shareUrl }).catch(function () {});
          }
        }
        menu.hidden = true;
      });
    })();
  </script>
  <main class="content">
    <div class="lead-area">
      <a class="top" href="${escapeHtml(top.link)}" data-i="0">
        ${top.image ? `<img src="${escapeHtml(top.image)}" alt="">` : ""}
        <span class="kw">${escapeHtml([top.section, top.category].filter(Boolean).join(" · ") || "오늘의 톱기사")}</span>
        <h2>${escapeHtml(top.title_ko)}</h2>
        <p>${lead(top)}</p>
        <span class="more">요약 읽기</span>
      </a>
      <section class="today">
        <h2>오늘의 3줄</h2>
        <ol>${today.map((t) => `<li>${escapeHtml(t)}</li>`).join("")}</ol>
      </section>
    </div>
    ${tabs}${sections}
  </main>

  <div id="sheet" class="sheet" hidden>
    <div class="back"></div>
    <div class="card" role="dialog" aria-modal="true" aria-labelledby="sh-t">
      <div class="hd"><span class="grab"></span><span class="kw" id="sh-k"></span><h2 id="sh-t"></h2><button class="x" type="button" aria-label="닫기">✕</button></div>
      <div class="bd">
        <p id="sh-s"></p>
        <a class="src" id="sh-u" target="_blank" rel="noopener"><img id="sh-m" alt=""><div><p id="sh-e"></p><span>원문 기사 보기 →</span></div></a>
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
        $('sh-k').textContent = d.k; $('sh-t').textContent = d.t; $('sh-s').textContent = d.s; $('sh-e').textContent = d.e;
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

  const html = buildHtml(data, pageUrl);
  fs.writeFileSync(path.join(docsDir, "index.html"), html, "utf8");

  const todayIso = formatDateISO();
  const keptDates = pruneAndListArchive(archiveDir, todayIso);
  fs.writeFileSync(path.join(archiveDir, `${todayIso}.html`), html, "utf8");
  fs.writeFileSync(path.join(archiveDir, "index.html"), buildArchiveIndexHtml(keptDates), "utf8");

  const telegramText = buildTelegramMessage(items, pageUrl);
  fs.writeFileSync(path.join(__dirname, "telegram_message.txt"), telegramText, "utf8");

  console.log(`docs/index.html, docs/archive/${todayIso}.html, telegram_message.txt 생성 완료 (보관 ${keptDates.length}일치)`);
}

main();
