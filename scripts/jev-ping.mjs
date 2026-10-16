// TypeSafe Jev 연결 테스트 (키 값은 출력하지 않음)
// 실행: node --env-file=.env.local scripts/jev-ping.mjs
const key = process.env.TYPESAFE_API_KEY?.trim();
if (!key) {
  console.error("TYPESAFE_API_KEY가 .env.local에 없습니다.");
  process.exit(1);
}

const t0 = Date.now();
const res = await fetch("https://api.typesafe.ai/v1/systemone", {
  method: "POST",
  headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
  body: JSON.stringify({
    model: "jev-latest",
    state: { text: "오늘 시험 망쳐서 너무 속상해" },
    questions: {
      emotion: {
        type: "choice",
        instructions: "What emotion does the speaker of `text` feel most?",
        criteria: {
          angry: null, disgust: null, fear: null, happy: null,
          neutral: null, sad: null, surprise: null,
        },
      },
    },
  }),
});

console.log(`HTTP ${res.status} (${Date.now() - t0}ms)`);
const body = await res.text();
try {
  console.log(JSON.stringify(JSON.parse(body), null, 2));
} catch {
  console.log(body);
}
