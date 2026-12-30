// thehill.com 첫 화면의 기사 링크를 화면에 나온 순서대로 출력한다.
// 접속이 막히거나 실패하면 [] 를 출력한다 (루틴은 그때 기사 중요도를 직접 판단한다).
// 사용법: node fetch_home.js [개수=15]
const limit = Number(process.argv[2]) || 15;

(async () => {
  let out = [];
  try {
    const res = await fetch("https://thehill.com/", { signal: AbortSignal.timeout(15000) });
    if (res.ok) {
      const html = await res.text();
      const seen = new Set();
      for (const m of html.matchAll(/href="(https:\/\/thehill\.com\/[a-z0-9\-\/]+\/\d{6,}-[a-z0-9\-]+\/?)"/g)) {
        const url = m[1].endsWith("/") ? m[1] : m[1] + "/";
        if (!seen.has(url)) { seen.add(url); out.push(url); }
        if (out.length >= limit) break;
      }
    } else {
      console.error(`thehill.com 첫 화면 응답 ${res.status}`);
    }
  } catch (e) {
    console.error(`thehill.com 첫 화면 접속 실패: ${e.message}`);
  }
  console.log(JSON.stringify(out, null, 2));
})();
