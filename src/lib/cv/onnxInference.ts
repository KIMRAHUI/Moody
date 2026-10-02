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

// EMA 스무딩 필터 가중치 (alpha = 0.35)
const EMA_ALPHA = 0.35;
let previousProbabilities: number[] | null = null;

let ortModule: any = null;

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
 * Softmax 함수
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

export function processRawLogits(logits: number[]): EmotionResult {
  return finalizeEmotionResult(softmax(logits));
}

export function processModelProbabilities(probs: number[]): EmotionResult {
  return finalizeEmotionResult(probs);
}

export function resetEMA(): void {
  previousProbabilities = null;
}

export const MODEL_URL = '/model/emotion_mobilenetv3_preprocessed.onnx';
export const MODEL_INPUT_SIZE = 224;

const NORM_MEAN = [0.485, 0.456, 0.406];
const NORM_STD = [0.229, 0.224, 0.225];

let sessionPromise: Promise<any> | null = null;

/**
 * ONNX 세션을 최초 1회만 생성해 재사용한다(싱글턴 lazy-load).
 */
export async function loadEmotionModel(): Promise<any> {
  if (typeof window === 'undefined') return null;
  const ort = await getOrt();
  if (!ort || !ort.InferenceSession) {
    throw new Error('ONNX Runtime Web 엔진을 초기화할 수 없습니다.');
  }

  if (!sessionPromise) {
    const timeoutPromise = new Promise<any>((_, reject) => {
      setTimeout(() => {
        reject(new Error('모델 로드 타임아웃(25초 초과) — 모델 파일/엔진 초기화 시간이 초과되었습니다.'));
      }, 25000);
    });

    const createSession = async () => {
      if (ort.env && ort.env.wasm) {
        ort.env.wasm.numThreads = 1;
        ort.env.wasm.wasmPaths = '/model/';
        // ONNX Runtime의 locateFile/URL parsing (url.replace) 버그를 방지하기 위해
        // WASM 바이너리를 브라우저 fetch로 먼저 직접 읽어서 wasmBinary로 직접 주입한다.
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

  return Array.from(outputTensor.data as Float32Array);
}
