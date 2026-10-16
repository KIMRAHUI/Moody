// TypeSafe Jev 얼굴 사진 감정 테스트 (이미지 기능은 실험 단계)
// 실행: node --env-file=.env.local scripts/jev-image.mjs [폴더 또는 파일...]
// 기본 폴더: test-faces/   (PNG/JPG, 가로·세로 280~1568px)
import { mkdir, readFile, readdir, stat, writeFile } from "node:fs/promises";
import path from "node:path";

const key = process.env.TYPESAFE_API_KEY?.trim();
if (!key) { console.error("TYPESAFE_API_KEY가 .env.local에 없습니다."); process.exit(1); }

const EMOTIONS = {
  angry: "Angry: furrowed brows, glaring eyes, tight lips.",
  disgust: "Disgusted: wrinkled nose, raised upper lip.",
  fear: "Afraid: wide eyes, raised brows, tense open mouth.",
  happy: "Happy: smiling, raised cheeks.",
  neutral: "Neutral: relaxed face, no clear expression.",
  sad: "Sad: drooping mouth corners, lowered gaze, inner brows raised.",
  surprise: "Surprised: raised brows, wide eyes, open mouth.",
};

async function collect(args) {
  const targets = args.length ? args : ["test-faces"];
  const files = [];
  for (const t of targets) {
    const s = await stat(t).catch(() => null);
    if (!s) { console.warn(`없음: ${t}`); continue; }
    if (s.isDirectory()) {
      for (const f of (await readdir(t)).sort())
        if (/\.(png|jpe?g)$/i.test(f)) files.push(path.join(t, f));
    } else files.push(t);
  }
  return files;
}

async function ask(file) {
  const bytes = await readFile(file);
  const type = /\.png$/i.test(file) ? "image/png" : "image/jpeg";
  const ref = `img-${crypto.randomUUID()}`;
  const request = {
    model: "jev-latest",
    state: { face: ref },
    assets: { [ref]: { type: "image", part: "face" } },
    questions: {
      emotion: {
        type: "choice",
        instructions: "Which facial expression does the person in `face` show most?",
        criteria: EMOTIONS,
      },
      face_visible: { type: "noul", instructions: "Is a human face clearly visible in `face`?" },
    },
  };
  const form = new FormData();
  form.append("request", new Blob([JSON.stringify(request)], { type: "application/json" }));
  form.append("face", new Blob([bytes], { type }), path.basename(file));

  const t0 = Date.now();
  const res = await fetch("https://api.typesafe.ai/v1/systemone", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "TypeSafe-Danger-Zone-Images": "true" },
    body: form,
  });
  const ms = Date.now() - t0;
  const body = await res.text();
  if (!res.ok) return { file, error: `HTTP ${res.status}: ${body.slice(0, 300)}`, ms };
  const json = JSON.parse(body);
  return { file, ms, json };
}

const files = await collect(process.argv.slice(2));
if (!files.length) {
  console.log("테스트할 사진이 없습니다. test-faces 폴더에 PNG/JPG를 넣어주세요.");
  process.exit(0);
}

// 파일명 규칙: <정답감정>__<조건>.jpg  (예: sad__dark.jpg). 규칙에 안 맞으면 정답 없이 결과만 표시
const parseName = (f) => {
  const m = path.basename(f).match(/^([a-z]+)__([a-z0-9]+)\./i);
  return m && EMOTIONS[m[1]] ? { label: m[1], cond: m[2] } : { label: null, cond: "기타" };
};

// 4개씩 동시에 요청
const results = [];
for (let i = 0; i < files.length; i += 4) {
  results.push(...(await Promise.all(files.slice(i, i + 4).map(ask))));
}

let totalTokens = 0;
const byCond = {};
const rows = [];
for (const r of results) {
  const { label, cond } = parseName(r.file);
  if (r.error) { console.log(`\n=== ${path.basename(r.file)}\n${r.error}`); continue; }
  const e = r.json.answers.emotion;
  const pTrue = label ? e.probabilities[label] : null;
  const ok = label ? e.choice === label : null;
  totalTokens += r.json.usage.input_tokens;
  if (label) {
    byCond[cond] ??= { n: 0, ok: 0, pSum: 0 };
    byCond[cond].n++; byCond[cond].ok += ok ? 1 : 0; byCond[cond].pSum += pTrue;
  }
  const top3 = Object.entries(e.probabilities).sort((a, b) => b[1] - a[1]).slice(0, 3)
    .map(([k, v]) => `${k} ${(v * 100).toFixed(0)}%`).join(", ");
  rows.push({ 파일: path.basename(r.file), 정답: label ?? "-", 예측: e.choice,
    맞음: ok === null ? "-" : ok ? "O" : "X", "정답확률": pTrue === null ? "-" : `${(pTrue * 100).toFixed(1)}%`,
    "상위3": top3, ms: r.ms, 토큰: r.json.usage.input_tokens });
}

console.log("\n[사진별 결과]");
console.table(rows);
if (Object.keys(byCond).length) {
  console.log("[조건별 요약]");
  console.table(Object.fromEntries(Object.entries(byCond).map(([c, v]) => [c, {
    장수: v.n, 정확도: `${((v.ok / v.n) * 100).toFixed(0)}% (${v.ok}/${v.n})`,
    "정답 평균확률": `${((v.pSum / v.n) * 100).toFixed(1)}%`,
  }])));
}
const usd = (totalTokens / 1e6) * 0.042;
console.log(`총 ${results.length}장, 입력 토큰 ${totalTokens}, 약 $${usd.toFixed(6)} (≈ ${(usd * 1445).toFixed(2)}원)`);

// 결과 원본 저장: experiments/results/jev-<폴더명>.json
const tag = (process.argv[2] ?? "test-faces").replace(/[\\/]+$/, "").split(/[\\/]/).pop();
await mkdir("experiments/results", { recursive: true });
const outPath = `experiments/results/jev-${tag}.json`;
await writeFile(outPath, JSON.stringify(results.map((r) => ({
  file: path.basename(r.file), ...parseName(r.file), ms: r.ms, error: r.error ?? null,
  model: r.json?.model, answers: r.json?.answers, usage: r.json?.usage,
})), null, 2));
console.log(`결과 저장: ${outPath}`);
