import { EmotionLabel } from '../music/types';

export const CLASS_NAMES: EmotionLabel[] = [
  'angry',
  'disgust',
  'fear',
  'happy',
  'neutral',
  'sad',
  'surprise',
];

export interface EmotionResult {
  dominantEmotion: EmotionLabel;
  probabilities: Record<EmotionLabel, number>;
  valence: number; // -1.0 (Sad/Angry) to +1.0 (Happy/Surprise)
  energy: number;  // 0.0 (Calm) to 1.0 (Excited/Angry)
}

// EMA 스무딩 가중치(alpha). 클수록 최근 프레임을 더 반영한다.
// 0.35는 반응성과 안정성의 절충으로 경험적으로 정한 값이다(값을 바꿔 비교한 실험은 하지 않았다).
const EMA_ALPHA = 0.35;
let previousProbabilities: number[] | null = null;

let ortModule: any = null;

/**
 * ONNX Runtime Web 객체를 얻는다. 이미 로드된 window.ort, npm import, /model/ort.min.js
 * 스크립트 주입 순서로 시도한다. 환경에 따라 npm import가 실패할 수 있어 스크립트 경로를 둔다.
 */
async function getOrt(): Promise<any> {
  if (typeof window === 'undefined') return null;
  if ((window as any).ort?.InferenceSession) {
    return (window as any).ort;
  }
  if (!ortModule) {
    try {
      const mod = await import('onnxruntime-web');
      ortModule = (mod as any).default?.InferenceSession
        ? (mod as any).default
        : (mod as any).InferenceSession
        ? mod
        : ((mod as any).default || mod);
    } catch (err) {
      console.warn('npm import(onnxruntime-web) fallback to script tag:', err);
    }
  }
  if (ortModule?.InferenceSession) {
    return ortModule;
  }

  return new Promise((resolve, reject) => {
    const existingScript = document.querySelector('script[src="/model/ort.min.js"]') as HTMLScriptElement;
    if (existingScript) {
      if ((window as any).ort?.InferenceSession) {
        resolve((window as any).ort);
        return;
      }
      existingScript.addEventListener('load', () => {
        if ((window as any).ort?.InferenceSession) {
          resolve((window as any).ort);
        } else {
          reject(new Error('window.ort 객체를 찾을 수 없습니다.'));
        }
      });
      existingScript.addEventListener('error', () => reject(new Error('/model/ort.min.js 로드 실패')));
      return;
    }

    const script = document.createElement('script');
    script.src = '/model/ort.min.js';
    script.async = true;
    script.onload = () => {
      if ((window as any).ort?.InferenceSession) {
        resolve((window as any).ort);
      } else {
        reject(new Error('window.ort.InferenceSession 로드 실패'));
      }
    };
    script.onerror = () => {
      reject(new Error('/model/ort.min.js 스크립트 로드 실패'));
    };
    document.head.appendChild(script);
  });
}

/**
 * Softmax. 로짓을 입력받는 휴리스틱 경로에서만 쓴다. 최댓값을 빼서 exp 계산의 오버플로를 막는다.
 * ONNX 모델은 그래프에 Softmax가 이미 포함돼 있어 이 함수를 거치면 안 된다.
 */
function softmax(logits: number[]): number[] {
  const maxLogit = Math.max(...logits);
  const exps = logits.map((val) => Math.exp(val - maxLogit));
  const sumExps = exps.reduce((a, b) => a + b, 0);
  return exps.map((val) => val / sumExps);
}

/**
 * EMA (Exponential Moving Average) 시계열 스무딩 필터
 */
function applyEMA(currentProbs: number[]): number[] {
  if (!previousProbabilities) {
    previousProbabilities = [...currentProbs];
    return currentProbs;
  }

  const smoothed = currentProbs.map((p, i) => {
    return EMA_ALPHA * p + (1 - EMA_ALPHA) * previousProbabilities![i];
  });

  previousProbabilities = [...smoothed];
  return smoothed;
}

/**
 * 확률 분포(probMap)로부터 Valence(-1~+1)/Energy(0~1) 지수를 계산하는 공통 로직.
 */
export function computeValenceEnergy(
  probMap: Record<EmotionLabel, number>
): { valence: number; energy: number } {
  const valence =
    probMap.happy * 1.0 +
    probMap.surprise * 0.5 +
    probMap.neutral * 0.0 -
    probMap.sad * 0.7 -
    probMap.angry * 0.8 -
    probMap.fear * 0.6 -
    probMap.disgust * 0.5;

  const energy =
    probMap.angry * 0.9 +
    probMap.surprise * 0.9 +
    probMap.happy * 0.7 +
    probMap.fear * 0.6 +
    probMap.disgust * 0.5 +
    probMap.neutral * 0.2 +
    probMap.sad * 0.1;

  return {
    valence: Math.max(-1, Math.min(1, valence)),
    energy: Math.max(0, Math.min(1, energy)),
  };
}

/**
 * 이미 0~1 확률 분포인 값에 대해 EMA 스무딩 + 최종 감정/Valence/Energy 산출
 */
function finalizeEmotionResult(probs: number[]): EmotionResult {
  const smoothedProbs = applyEMA(probs);

  const probMap: Record<EmotionLabel, number> = {
    angry: smoothedProbs[0] || 0,
    disgust: smoothedProbs[1] || 0,
    fear: smoothedProbs[2] || 0,
    happy: smoothedProbs[3] || 0,
    neutral: smoothedProbs[4] || 0,
    sad: smoothedProbs[5] || 0,
    surprise: smoothedProbs[6] || 0,
  };

  let maxIdx = 0;
  let maxVal = smoothedProbs[0] || 0;
  smoothedProbs.forEach((val, idx) => {
    if (val > maxVal) {
      maxVal = val;
      maxIdx = idx;
    }
  });

  const dominantEmotion = CLASS_NAMES[maxIdx] || 'neutral';
  const { valence, energy } = computeValenceEnergy(probMap);

  return {
    dominantEmotion,
    probabilities: probMap,
    valence,
    energy,
  };
}

/** 로짓 입력용. Softmax를 적용한 뒤 EMA와 감정 계산을 한다(휴리스틱 경로 전용). */
export function processRawLogits(logits: number[]): EmotionResult {
  return finalizeEmotionResult(softmax(logits));
}

/**
 * 이미 확률인 입력용(ONNX 모델 출력, Jev 서버 응답). Softmax를 다시 적용하지 않는다.
 * 이런 입력에 processRawLogits를 쓰면 이중 Softmax가 되어 분포가 평평해지고,
 * 웃는 얼굴도 neutral이나 sad로 나오는 문제가 생긴다.
 */
export function processModelProbabilities(probs: number[]): EmotionResult {
  return finalizeEmotionResult(probs);
}

export function resetEMA(): void {
  previousProbabilities = null;
}

// 파일명을 바꾸지 않고 모델을 교체하면 캐시(1일 + 7일 stale-while-revalidate) 때문에
// 이전 모델이 계속 쓰일 수 있다. 모델을 교체할 때는 파일명을 함께 바꾼다.
export const MODEL_URL = '/model/emotion_mobilenetv3_preprocessed.onnx';
export const MODEL_INPUT_SIZE = 224;

// 학습 때 사용한 ImageNet 정규화 값과 같아야 한다(학습: Normalize(ImageNet mean, std)).
const NORM_MEAN = [0.485, 0.456, 0.406];
const NORM_STD = [0.229, 0.224, 0.225];

let sessionPromise: Promise<any> | null = null;

/**
 * ONNX 세션을 처음 필요할 때 한 번만 생성하고 이후에는 재사용한다.
 */
export async function loadEmotionModel(): Promise<any> {
  if (typeof window === 'undefined') return null;
  const ort = await getOrt();
  if (!ort || !ort.InferenceSession) {
    throw new Error('ONNX Runtime Web 엔진을 초기화할 수 없습니다.');
  }

  if (!sessionPromise) {
    // 모델 로드가 끝나지 않는 경우를 대비한 25초 타임아웃.
    const timeoutPromise = new Promise<any>((_, reject) => {
      setTimeout(() => {
        reject(new Error('모델 로드 타임아웃(25초 초과) — 모델 파일/엔진 초기화 시간이 초과되었습니다.'));
      }, 25000);
    });

    const createSession = async () => {
      if (ort.env && ort.env.wasm) {
        // 멀티스레드 WASM은 SharedArrayBuffer(COOP/COEP 헤더)가 필요한데 이 배포에는 헤더가 없어
        // 단일 스레드로 고정한다. 설정하지 않으면 모델 로드가 끝나지 않는 문제가 있었다.
        ort.env.wasm.numThreads = 1;
        ort.env.wasm.wasmPaths = '/model/';
        // locateFile/URL 파싱 문제를 피하기 위해 WASM 바이너리를 fetch로 직접 읽어 wasmBinary로 주입한다.
        // 이때 로드된 런타임(JSEP 빌드)과 같은 빌드의 wasm을 써야 한다. 빌드가 어긋나면
        // `no available backend found` 오류가 났다.
        if (!ort.env.wasm.wasmBinary) {
          try {
            let wasmRes = await fetch('/model/ort-wasm-simd-threaded.jsep.wasm');
            if (!wasmRes.ok) {
              wasmRes = await fetch('/model/ort-wasm-simd-threaded.wasm');
            }
            if (wasmRes.ok) {
              const wasmBuf = await wasmRes.arrayBuffer();
              ort.env.wasm.wasmBinary = wasmBuf;
            }
          } catch (e) {
            console.warn('WASM binary pre-fetch fallback:', e);
          }
        }
      }

      const res = await fetch(MODEL_URL);
      if (!res.ok) {
        throw new Error(`모델 파일 HTTP 요청 실패 (${res.status} ${res.statusText})`);
      }
      const buffer = await res.arrayBuffer();
      const bytes = new Uint8Array(buffer);
      return await ort.InferenceSession.create(bytes, {
        executionProviders: ['wasm'],
        graphOptimizationLevel: 'all',
      });
    };

    sessionPromise = Promise.race([
      createSession(),
      timeoutPromise,
    ]).catch((err) => {
      console.error('ONNX 감정 분류 모델 로드 실패 — 휴리스틱 분석 방식으로 폴백합니다:', err);
      sessionPromise = null;
      throw err;
    });
  }
  return sessionPromise;
}

/**
 * 224x224 ImageData를 모델 입력 텐서로 변환해 추론을 실행한다.
 */
export async function runEmotionModel(
  session: any,
  imageData: ImageData
): Promise<number[]> {
  const ort = await getOrt();
  if (!ort) return [];

  // RGBA(0~255, HWC)를 RGB(0~1, CHW)로 바꾸고 ImageNet 정규화를 적용한다.
  // 학습 전처리(ToTensor + Normalize)와 같은 순서다.
  const { data, width, height } = imageData;
  const pixelCount = width * height;
  const floatData = new Float32Array(3 * pixelCount);

  for (let i = 0; i < pixelCount; i++) {
    const r = data[i * 4] / 255;
    const g = data[i * 4 + 1] / 255;
    const b = data[i * 4 + 2] / 255;
    floatData[i] = (r - NORM_MEAN[0]) / NORM_STD[0];
    floatData[pixelCount + i] = (g - NORM_MEAN[1]) / NORM_STD[1];
    floatData[pixelCount * 2 + i] = (b - NORM_MEAN[2]) / NORM_STD[2];
  }

  const inputTensor = new ort.Tensor('float32', floatData, [1, 3, height, width]);
  const inputName = session.inputNames[0] || 'input';
  const results = await session.run({ [inputName]: inputTensor });
  const outputName = session.outputNames[0] || 'output';
  const outputTensor = results[outputName];

  // 출력은 Softmax가 포함된 [1, 7] 확률이다.
  return Array.from(outputTensor.data as Float32Array);
}
