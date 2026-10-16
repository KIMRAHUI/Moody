import { NextRequest, NextResponse } from 'next/server';
import type { EmotionLabel } from '@/lib/music/types';

// TypeSafe Jev 표정 인식 프록시.
// - API 키(TYPESAFE_API_KEY)는 이 서버 라우트에서만 사용한다. 클라이언트는 api.typesafe.ai를 직접 호출하지 않는다.
// - SDK(@typesafe-ai/sdk)는 Node 22 이상이 필요해 배포 런타임을 보장할 수 없으므로 fetch + FormData로 직접 호출한다.
//   호출 형식은 scripts/jev-image.mjs의 ask()와 동일하다.
// - 이미지는 어디에도 저장하지 않고, 응답/로그에 키나 이미지 바이트를 남기지 않는다.
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// src/lib/cv/onnxInference.ts의 CLASS_NAMES와 같은 순서여야 한다.
// (onnxInference.ts는 onnxruntime-web 동적 import를 포함하고 있어 서버 번들에 끌어오지 않으려고 순서만 복제한다.)
const CLASS_ORDER: EmotionLabel[] = ['angry', 'disgust', 'fear', 'happy', 'neutral', 'sad', 'surprise'];

const EMOTION_CRITERIA: Record<EmotionLabel, string> = {
  angry: 'Angry: furrowed brows, glaring eyes, tight lips.',
  disgust: 'Disgusted: wrinkled nose, raised upper lip.',
  fear: 'Afraid: wide eyes, raised brows, tense open mouth.',
  happy: 'Happy: smiling, raised cheeks.',
  neutral: 'Neutral: relaxed face, no clear expression.',
  sad: 'Sad: drooping mouth corners, lowered gaze, inner brows raised.',
  surprise: 'Surprised: raised brows, wide eyes, open mouth.',
};

const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
const ALLOWED_TYPES = new Set(['image/jpeg', 'image/png']);
const UPSTREAM_TIMEOUT_MS = 4000;

// 호출 제한: 키당 분당 40회.
// 주의: 메모리 Map 방식이라 서버리스(Vercel) 환경에서는 인스턴스마다 따로 센다.
// 인스턴스가 여러 개 뜨면 실제 허용량은 40 × 인스턴스 수가 될 수 있고, 콜드 스타트 시 카운트가 초기화된다.
// 엄격한 전역 제한이 필요해지면 Upstash Redis 같은 외부 저장소로 옮긴다.
const RATE_LIMIT = 40;
const RATE_WINDOW_MS = 60_000;
const rateBuckets = new Map<string, { count: number; windowStart: number }>();

function getApiKey(): string | null {
  const key = process.env.TYPESAFE_API_KEY?.trim();
  return key ? key : null;
}

// 호출 제한 키는 접속 IP로 만든다(Vercel이 x-forwarded-for에 실제 IP를 넣어준다).
// 로그인 세션과 무관하게 동작하도록 의도적으로 세션 모듈에 의존하지 않는다.
function getRateLimitKey(request: NextRequest): string {
  const forwarded = request.headers.get('x-forwarded-for');
  const ip = forwarded?.split(',')[0]?.trim() || request.headers.get('x-real-ip') || 'unknown';
  return `ip:${ip}`;
}

function isRateLimited(key: string): boolean {
  const now = Date.now();

  // 오래된 버킷이 무한히 쌓이지 않도록 가끔 정리한다.
  if (rateBuckets.size > 5000) {
    rateBuckets.forEach((bucket, k) => {
      if (now - bucket.windowStart > RATE_WINDOW_MS) rateBuckets.delete(k);
    });
  }

  const bucket = rateBuckets.get(key);
  if (!bucket || now - bucket.windowStart > RATE_WINDOW_MS) {
    rateBuckets.set(key, { count: 1, windowStart: now });
    return false;
  }
  bucket.count += 1;
  return bucket.count > RATE_LIMIT;
}

/**
 * 토글 노출 여부 확인용. 이미지를 받지 않고 TypeSafe도 호출하지 않는다.
 */
export async function GET() {
  if (!getApiKey()) {
    return NextResponse.json({ error: 'jev_disabled' }, { status: 503 });
  }
  return NextResponse.json({ enabled: true });
}

export async function POST(request: NextRequest) {
  const apiKey = getApiKey();
  if (!apiKey) {
    return NextResponse.json({ error: 'jev_disabled' }, { status: 503 });
  }

  if (isRateLimited(getRateLimitKey(request))) {
    return NextResponse.json({ error: 'rate_limited' }, { status: 429 });
  }

  let image: Blob | null = null;
  try {
    const form = await request.formData();
    const value = form.get('image');
    if (value && typeof value !== 'string') {
      image = value;
    }
  } catch {
    return NextResponse.json({ error: 'invalid_form' }, { status: 400 });
  }

  if (!image || image.size === 0) {
    return NextResponse.json({ error: 'image_required' }, { status: 400 });
  }
  if (!ALLOWED_TYPES.has(image.type)) {
    return NextResponse.json({ error: 'unsupported_type' }, { status: 400 });
  }
  if (image.size > MAX_IMAGE_BYTES) {
    return NextResponse.json({ error: 'image_too_large' }, { status: 400 });
  }

  const ref = `img-${crypto.randomUUID()}`;
  const jevRequest = {
    model: 'jev-latest',
    state: { face: ref },
    assets: { [ref]: { type: 'image', part: 'face' } },
    questions: {
      emotion: {
        type: 'choice',
        instructions: 'Which facial expression does the person in `face` show most?',
        criteria: EMOTION_CRITERIA,
      },
      face_visible: { type: 'noul', instructions: 'Is a human face clearly visible in `face`?' },
    },
  };

  const upstreamForm = new FormData();
  upstreamForm.append('request', new Blob([JSON.stringify(jevRequest)], { type: 'application/json' }));
  upstreamForm.append('face', image, image.type === 'image/png' ? 'face.png' : 'face.jpg');

  const t0 = Date.now();
  let upstream: Response;
  try {
    upstream = await fetch('https://api.typesafe.ai/v1/systemone', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'TypeSafe-Danger-Zone-Images': 'true', // 이미지 기능은 실험 단계라 필수
      },
      body: upstreamForm,
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
      cache: 'no-store',
    });
  } catch (err: any) {
    const isTimeout = err?.name === 'TimeoutError' || err?.name === 'AbortError';
    console.warn('[jev-emotion] upstream request failed:', isTimeout ? 'timeout' : 'network');
    return NextResponse.json(
      { error: 'jev_upstream', status: isTimeout ? 'timeout' : 'network' },
      { status: 502 }
    );
  }
  const latencyMs = Date.now() - t0;

  if (!upstream.ok) {
    // 응답 본문은 기록하지 않는다(상태 코드만).
    console.warn('[jev-emotion] upstream status:', upstream.status);
    return NextResponse.json({ error: 'jev_upstream', status: upstream.status }, { status: 502 });
  }

  let json: any;
  try {
    json = await upstream.json();
  } catch {
    return NextResponse.json({ error: 'jev_upstream', status: 'invalid_json' }, { status: 502 });
  }

  const emotion = json?.answers?.emotion;
  const rawProbs = emotion?.probabilities;
  if (!rawProbs || typeof rawProbs !== 'object') {
    return NextResponse.json({ error: 'jev_upstream', status: 'invalid_answer' }, { status: 502 });
  }

  const ordered = CLASS_ORDER.map((label) => {
    const v = Number(rawProbs[label]);
    return Number.isFinite(v) && v > 0 ? v : 0;
  });
  const sum = ordered.reduce((a, b) => a + b, 0);
  if (sum <= 0) {
    return NextResponse.json({ error: 'jev_upstream', status: 'invalid_answer' }, { status: 502 });
  }
  const probabilities = ordered.map((v) => v / sum);

  const confidence = Number(emotion?.confidence);
  const faceVisibleRaw = Number(json?.answers?.face_visible?.noul);

  return NextResponse.json({
    probabilities,
    confidence: Number.isFinite(confidence) ? confidence : 0,
    // noul 값이 빠져 있으면 얼굴 판정을 보류(1)하고 감정 결과는 그대로 쓴다.
    faceVisible: Number.isFinite(faceVisibleRaw) ? faceVisibleRaw : 1,
    model: typeof json?.model === 'string' ? json.model : 'jev',
    latencyMs,
  });
}
