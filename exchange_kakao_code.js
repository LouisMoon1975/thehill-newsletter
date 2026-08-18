const { loadConfig, saveConfig } = require("./kakao.js");

async function main() {
  const code = process.argv[2];
  if (!code) {
    console.error("사용법: node exchange_kakao_code.js <authorization_code>");
    process.exit(1);
  }

  const config = loadConfig();

  const body = new URLSearchParams({
    grant_type: "authorization_code",
    client_id: config.rest_api_key,
    client_secret: config.client_secret,
    redirect_uri: config.redirect_uri,
    code,
  });

  const res = await fetch("https://kauth.kakao.com/oauth/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });

  const data = await res.json();
  if (!res.ok) {
    console.error("토큰 교환 실패:", JSON.stringify(data));
    process.exit(1);
  }

  config.access_token = data.access_token;
  config.refresh_token = data.refresh_token;
  saveConfig(config);

  console.log("새 access_token / refresh_token이 kakao_config.json에 저장됐습니다.");
}

main().catch((err) => {
  console.error("실패:", err.message);
  process.exit(1);
});
