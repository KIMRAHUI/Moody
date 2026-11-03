'use client';

import { useEffect, useRef, useState, useCallback } from 'react';
import { EmotionLabel } from '../music/types';
import {
  processRawLogits,
  processModelProbabilities,
  resetEMA,
  EmotionResult,
  loadEmotionModel,
  runEmotionModel,
  MODEL_INPUT_SIZE,
} from './onnxInference';
import { loadFaceMesh, detectFaceBounds, FaceLandmarkBounds } from './faceDetection';

export type EmotionEngine = 'local' | 'jev';
/** 실제로 지금 결과를 내고 있는 엔진. fallback = Jev를 골랐지만 연속 실패로 잠시 로컬 모델을 쓰는 중 */
export type ActiveEmotionEngine = 'local' | 'jev' | 'fallback';
/** 뷰파인더 안내용: 얼굴이 너무 가깝거나(크롭이 화면 밖으로 넘침) 얼굴을 못 찾는 상태 */
export type FramingHint = 'ok' | 'tooClose' | 'noFace';

interface UseWebcamEmotionOptions {
  onEmotionDetected?: (result: EmotionResult) => void;
  autoSwitchEmotion?: boolean;
  /** 기본값 'local'. 'jev'면 얼굴 크롭을 /api/jev-emotion(TypeSafe Jev)으로 보내 추론한다. */
  engine?: EmotionEngine;
}

// ── TypeSafe Jev 옵션 엔진 설정 (실험 근거: README의 "비교 실험: Beta vs Moody") ──
// Jev는 이미지 한 변이 280px 미만이면 거절하고, 저해상도에선 확신도가 떨어져서 320px로 보낸다.
const JEV_INPUT_SIZE = 320;
// 응답 시간(로컬 테스트 약 200ms, 배포 환경 약 460ms)은 문제가 되지 않지만,
// 비용과 호출 제한(서버 분당 40회)을 고려해 1.5초 간격으로 보낸다.
const JEV_INTERVAL_MS = 1500;
const JEV_CLIENT_TIMEOUT_MS = 6000;
// 연속 2회 실패하면 30초 동안 로컬 모델로 폴백했다가 다시 시도한다.
const JEV_MAX_CONSECUTIVE_FAILURES = 2;
const JEV_FALLBACK_MS = 30_000;
// Jev가 "얼굴이 안 보인다"고 판단한 프레임은 EMA에 섞지 않는다.
const JEV_MIN_FACE_VISIBLE = 0.5;
// 안내 문구가 깜빡이지 않도록 같은 상태가 이 시간 이상 이어질 때만 바꾼다.
const FRAMING_HINT_HOLD_MS = 1000;
// FaceMesh가 이 시간 이상 얼굴을 못 찾으면 noFace로 본다(순간적인 놓침은 무시).
const NO_FACE_AFTER_MS = 2000;

interface FaceCrop {
  sx: number;
  sy: number;
  size: number;
  /** 얼굴 × 1.25 정사각형이 화면 짧은 변보다 커서 잘린 크롭(= 카메라가 너무 가까움) */
  tooClose: boolean;
  /** FaceMesh 얼굴 위치 기반 크롭이면 true, 고정 비율 폴백이면 false */
  fromFace: boolean;
}

export function useWebcamEmotion(options: UseWebcamEmotionOptions = {}) {
  const { onEmotionDetected, autoSwitchEmotion = true, engine = 'local' } = options;

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null); // 휴리스틱 분석용(저해상도)
  const modelCanvasRef = useRef<HTMLCanvasElement | null>(null); // 실제 ONNX 모델 입력용(224x224)
  const animationFrameRef = useRef<number | null>(null);

  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [isWebcamActive, setIsWebcamActive] = useState(false);
  const [permissionError, setPermissionError] = useState<string | null>(null);
  const [currentResult, setCurrentResult] = useState<EmotionResult | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isModelActive, setIsModelActive] = useState(false);
  const [modelLoadError, setModelLoadError] = useState<string | null>(null);

  const streamRef = useRef<MediaStream | null>(null);
  const lastEmotionRef = useRef<EmotionLabel>('neutral');
  const stableCountRef = useRef<number>(0);
  const prevFrameDataRef = useRef<Uint8ClampedArray | null>(null);

  const modelSessionRef = useRef<any>(null);
  const modelReadyRef = useRef(false);
  const isInferencingRef = useRef(false);
  const lastInferenceTimeRef = useRef(0);

  const faceMeshRef = useRef<any>(null);
  const lastFaceBoundsRef = useRef<FaceLandmarkBounds | null>(null);
  const faceDetectInFlightRef = useRef(false);
  const lastFaceDetectTimeRef = useRef(0);
  const lastFaceFoundAtRef = useRef(0);
  const faceSearchStartedAtRef = useRef(0);

  // ── Jev 엔진 상태 ──
  const engineRef = useRef<EmotionEngine>(engine);
  const jevCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const jevInFlightRef = useRef(false);
  const lastJevRequestTimeRef = useRef(0);
  const jevFailuresRef = useRef(0);
  const jevFallbackUntilRef = useRef(0);
  const jevDisabledRef = useRef(false); // 서버에 키가 없으면(503) 이 세션 동안 Jev를 끈다
  const activeEngineRef = useRef<ActiveEmotionEngine>('local');
  const [activeEngine, setActiveEngine] = useState<ActiveEmotionEngine>('local');
  const [lastJevLatencyMs, setLastJevLatencyMs] = useState<number | null>(null);
  // null = 아직 확인 중, true/false = 서버에 TYPESAFE_API_KEY가 설정돼 있는지
  const [jevAvailable, setJevAvailable] = useState<boolean | null>(null);

  // ── 뷰파인더 안내(너무 가까움/얼굴 없음) ──
  const [framingHint, setFramingHint] = useState<FramingHint>('ok');
  const framingHintRef = useRef<FramingHint>('ok');
  const pendingHintRef = useRef<{ hint: FramingHint; since: number }>({ hint: 'ok', since: 0 });

  /**
   * 카메라 스트림 켜기 (전면 'user' / 후면 'environment' 지원)
   */
  const startWebcam = useCallback(async (targetFacingMode?: 'user' | 'environment') => {
    const modeToUse = targetFacingMode || facingMode;
    setPermissionError(null);
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error('이 브라우저는 웹캠 접근을 지원하지 않습니다.');
      }

      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
      }

      // [모바일] 예전엔 640x480을 요청했는데, 일부 안드로이드 기기는 그 해상도를 맞추려고
      // 센서 중앙을 디지털 크롭해서 화각이 좁아졌다(얼굴이 확대돼 보임). 모델 입력은 어차피
      // 224px(로컬)/320px(Jev)로 줄이므로 더 높은 해상도를 받아도 손해가 없다.
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 1280 },
          height: { ideal: 720 },
          facingMode: modeToUse,
        },
        audio: false,
      });

      // 줌을 지원하는 기기(주로 안드로이드 Chrome)에서는 가장 넓은 화각으로 맞춘다.
      // iOS Safari 등 미지원 환경에서는 조용히 무시한다.
      try {
        const track = stream.getVideoTracks()[0];
        const caps = (track?.getCapabilities?.() ?? {}) as MediaTrackCapabilities & {
          zoom?: { min?: number };
        };
        if (track && caps.zoom && typeof caps.zoom.min === 'number') {
          await track.applyConstraints({
            advanced: [{ zoom: caps.zoom.min } as unknown as MediaTrackConstraintSet],
          });
        }
      } catch {
        /* zoom 미지원 */
      }

      streamRef.current = stream;
      faceSearchStartedAtRef.current = Date.now();
      lastFaceFoundAtRef.current = 0;
      setIsWebcamActive(true);
      setIsAnalyzing(true);

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        videoRef.current.play().catch((e) => console.warn('Play video stream exception:', e));
      }

      const initModel = () => {
        modelSessionRef.current = null;
        modelReadyRef.current = false;
        setIsModelActive(false);
        setModelLoadError(null);
        loadEmotionModel()
          .then((session) => {
            modelSessionRef.current = session;
            modelReadyRef.current = true;
            setIsModelActive(true);
            setModelLoadError(null);
          })
          .catch((err) => {
            modelReadyRef.current = false;
            setIsModelActive(false);
            const name = err?.name ? `${err.name}: ` : '';
            const message = err?.message ? String(err.message) : String(err);
            setModelLoadError(`${name}${message}`);
          });
      };

      if (!modelSessionRef.current) {
        initModel();
      }

      // 얼굴 위치 기반 크롭을 위한 FaceMesh도 같이 백그라운드 로드 시작.
      // 실패해도 감정 분석 자체는 고정 비율 크롭으로 계속 동작하므로 조용히 무시한다.
      if (!faceMeshRef.current) {
        loadFaceMesh()
          .then((fm) => {
            faceMeshRef.current = fm;
          })
          .catch(() => {
            faceMeshRef.current = null;
          });
      }
    } catch (err: any) {
      console.error('Webcam permission error:', err);
      let msg = '웹캠을 켤 수 없습니다. 카메라인증 및 권한을 확인해주세요.';
      if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
        msg = '카메라 접근 권한이 거부되었습니다. 브라우저 주소창 왼쪽 아이콘을 눌러 카메라 권한을 허용해 주세요.';
      } else if (err.name === 'NotFoundError' || err.name === 'DevicesNotFoundError') {
        msg = '연결된 카메라 장치를 찾을 수 없습니다. 웹캠이 올바르게 연결되어 있는지 확인해 주세요.';
      }
      setPermissionError(msg);
      setIsWebcamActive(false);
      setIsAnalyzing(false);
    }
  }, []);

  /**
   * 카메라 스트림 끄기
   */
  const stopWebcam = useCallback(() => {
    if (animationFrameRef.current) {
      cancelAnimationFrame(animationFrameRef.current);
      animationFrameRef.current = null;
    }

    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }

    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }

    setIsWebcamActive(false);
    setIsAnalyzing(false);
    resetEMA();
    // 다음에 캠을 다시 켰을 때 이전 세션의 얼굴 위치를 그대로 재사용하지 않도록 초기화.
    lastFaceBoundsRef.current = null;
    jevFailuresRef.current = 0;
    jevFallbackUntilRef.current = 0;
    framingHintRef.current = 'ok';
    pendingHintRef.current = { hint: 'ok', since: 0 };
    setFramingHint('ok');
  }, []);

  /**
   * 전면('user') / 후면('environment') 카메라 전환
   */
  const toggleFacingMode = useCallback(async () => {
    const nextMode = facingMode === 'user' ? 'environment' : 'user';
    setFacingMode(nextMode);
    if (isWebcamActive) {
      await startWebcam(nextMode);
    }
  }, [facingMode, isWebcamActive, startWebcam]);

  /**
   * 새 분석 결과를 반영하고, 같은 감정이 3회 연속 감지되면 상위 컴포넌트로 알린다.
   * 휴리스틱, 로컬 모델, Jev 세 분석 경로가 공통으로 사용한다.
   */
  const applyEmotionResult = useCallback(
    (result: EmotionResult) => {
      setCurrentResult(result);

      if (result.dominantEmotion === lastEmotionRef.current) {
        stableCountRef.current += 1;
      } else {
        stableCountRef.current = 0;
        lastEmotionRef.current = result.dominantEmotion;
      }

      if (stableCountRef.current >= 2 && autoSwitchEmotion && onEmotionDetected) {
        onEmotionDetected(result);
      }
    },
    [autoSwitchEmotion, onEmotionDetected]
  );

  /**
   * FaceMesh로 얼굴 위치를 갱신한다(약 700ms 간격, 비동기). 로컬/Jev 두 엔진이 공유한다.
   */
  const updateFaceBounds = useCallback((video: HTMLVideoElement) => {
    // [중요] 화면 중앙을 고정 비율로 자르는 방식은 앉은 위치나 카메라 거리가
    // 바뀔 때 얼굴이 크롭 밖으로 벗어나거나 옷과 배경이 많이 섞여 예측이 계속
    // 흔들렸다. 그래서 FaceMesh로 약 700ms 간격으로 실제 얼굴 위치를 찾고,
    // 그 위치를 기준으로 정사각형 크롭을 계산한다.
    const now = Date.now();
    if (
      faceMeshRef.current &&
      !faceDetectInFlightRef.current &&
      now - lastFaceDetectTimeRef.current > 700
    ) {
      lastFaceDetectTimeRef.current = now;
      faceDetectInFlightRef.current = true;
      detectFaceBounds(faceMeshRef.current, video)
        .then((bounds) => {
          // 이번에 얼굴을 찾지 못해도 바로 고정 비율 크롭으로 바꾸지 않고, 마지막으로
          // 찾은 위치를 유지한다(고개를 잠깐 돌려도 크롭이 크게 바뀌지 않도록).
          if (bounds) {
            lastFaceBoundsRef.current = bounds;
            lastFaceFoundAtRef.current = Date.now();
          }
        })
        .finally(() => {
          faceDetectInFlightRef.current = false;
        });
    }
  }, []);

  /**
   * 현재 프레임에서 모델 입력용 정사각형 크롭 영역을 계산한다. 로컬/Jev 공용.
   */
  const computeFaceCrop = useCallback((video: HTMLVideoElement): FaceCrop => {
    // 카메라 원본 프레임을 비율 그대로 정사각형에 맞춰 늘리거나 줄이면 얼굴이
    // 찌그러져 모델 예측이 크게 틀어진다. 먼저 정사각형으로 잘라낸 뒤 리사이즈한다.
    const vw = video.videoWidth || 640;
    const vh = video.videoHeight || 480;
    const fullCropSize = Math.min(vw, vh);
    const fullSx = (vw - fullCropSize) / 2;
    const fullSy = (vh - fullCropSize) / 2;

    const bounds = lastFaceBoundsRef.current;
    if (bounds) {
      const faceLeftPx = bounds.minX * vw;
      const faceRightPx = bounds.maxX * vw;
      const faceTopPx = bounds.minY * vh;
      const faceBottomPx = bounds.maxY * vh;
      const faceCxPx = (faceLeftPx + faceRightPx) / 2;
      const faceCyPx = (faceTopPx + faceBottomPx) / 2;
      const faceWidthPx = faceRightPx - faceLeftPx;
      const faceHeightPx = faceBottomPx - faceTopPx;
      // [중요] Colab 학습 코드(moodV2.ipynb)의 전처리를 직접 확인한 결과, 학습에 쓴
      // FER-2013 이미지는 이미 얼굴만 꽉 차게 잘려 있고 Resize((224,224))만 적용된다.
      // 즉 모델은 얼굴 주변 여백이 거의 없는 이미지로 학습됐다. 랜드마크 경계 상자는
      // 이마 위와 턱 아래를 조금 덜 포함하는 경향이 있어 약간의 여백은 필요하지만,
      // 처음 사용한 1.6배는 배경과 옷, 어깨가 학습 데이터보다 훨씬 많이 섞였다.
      // 학습 데이터의 분포에 가깝게 맞추기 위해 1.25배로 줄였다.
      const rawSize = Math.max(faceWidthPx, faceHeightPx) * 1.25;
      const clampedSize = Math.min(rawSize, fullCropSize);
      let boxSx = faceCxPx - clampedSize / 2;
      let boxSy = faceCyPx - clampedSize / 2;
      boxSx = Math.max(0, Math.min(boxSx, vw - clampedSize));
      boxSy = Math.max(0, Math.min(boxSy, vh - clampedSize));
      return {
        sx: boxSx,
        sy: boxSy,
        size: clampedSize,
        // [모바일] 휴대폰을 얼굴 가까이 들면 크롭이 화면 짧은 변에 걸려 이마/턱이 잘린다.
        tooClose: rawSize > fullCropSize,
        fromFace: true,
      };
    }
    // 대체 경로: 얼굴 위치를 아직 찾지 못했을 때 쓰는 고정 비율 크롭.
    // 실제 모델 입력 이미지로 확인한 값이다(좌측 26.8%, 상단 8.9% 지점부터 가로·세로 52%).
    return {
      sx: fullSx + fullCropSize * 0.268,
      sy: fullSy + fullCropSize * 0.089,
      size: fullCropSize * 0.52,
      tooClose: false,
      fromFace: false,
    };
  }, []);

  /**
   * 크롭 상태에 따라 뷰파인더 안내 문구를 갱신한다. 같은 상태가 1초 이상 이어질 때만 바꾼다.
   */
  const updateFramingHint = useCallback((crop: FaceCrop) => {
    const now = Date.now();
    let next: FramingHint = 'ok';
    if (crop.tooClose) {
      next = 'tooClose';
    } else if (faceMeshRef.current) {
      // FaceMesh가 로드됐는데 일정 시간 얼굴을 못 찾은 경우만 noFace(로드 실패 시엔 안내하지 않음)
      const lastSeen = lastFaceFoundAtRef.current || faceSearchStartedAtRef.current;
      if (now - lastSeen > NO_FACE_AFTER_MS) next = 'noFace';
    }

    const pending = pendingHintRef.current;
    if (pending.hint !== next) {
      pendingHintRef.current = { hint: next, since: now };
      return;
    }
    if (framingHintRef.current !== next && now - pending.since >= FRAMING_HINT_HOLD_MS) {
      framingHintRef.current = next;
      setFramingHint(next);
    }
  }, []);

  /**
   * 실제 학습된 ONNX 모델(MobileNetV3)로 현재 비디오 프레임의 표정을 추론한다.
   */
  const runModelInference = useCallback(
    async (video: HTMLVideoElement) => {
      const session = modelSessionRef.current;
      if (!session) return;

      try {
        if (!modelCanvasRef.current) {
          modelCanvasRef.current = document.createElement('canvas');
        }
        const canvas = modelCanvasRef.current;
        canvas.width = MODEL_INPUT_SIZE;
        canvas.height = MODEL_INPUT_SIZE;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) return;

        const crop = computeFaceCrop(video);
        ctx.drawImage(video, crop.sx, crop.sy, crop.size, crop.size, 0, 0, MODEL_INPUT_SIZE, MODEL_INPUT_SIZE);
        const imageData = ctx.getImageData(0, 0, MODEL_INPUT_SIZE, MODEL_INPUT_SIZE);

        // 이 ONNX 모델은 그래프 안에 Softmax가 이미 포함돼 있어 출력이 곧 확률이다.
        // processRawLogits(Softmax 재적용)를 쓰면 이중 Softmax로 분포가 평평해져서
        // 웃고 있어도 neutral이나 sad로 나오는 문제가 생긴다. 반드시 이 경로를 쓴다.
        const modelProbs = await runEmotionModel(session, imageData);
        // 추론 도중 Jev로 전환됐다면 이 결과는 버린다(두 모델 분포를 같은 EMA에 섞지 않기 위해).
        if (activeEngineRef.current === 'jev') return;
        const result = processModelProbabilities(modelProbs);
        applyEmotionResult(result);
      } catch (e) {
        console.warn('ONNX 모델 추론 예외(다음 프레임은 휴리스틱으로 폴백):', e);
      }
    },
    [applyEmotionResult, computeFaceCrop]
  );

  /**
   * Jev 호출 실패를 기록하고, 연속 실패가 쌓이면 일정 시간 로컬 모델로 폴백한다.
   */
  const recordJevFailure = useCallback(() => {
    jevFailuresRef.current += 1;
    if (jevFailuresRef.current >= JEV_MAX_CONSECUTIVE_FAILURES) {
      jevFailuresRef.current = 0;
      jevFallbackUntilRef.current = Date.now() + JEV_FALLBACK_MS;
    }
  }, []);

  /**
   * TypeSafe Jev(옵션 엔진)로 현재 얼굴 크롭의 표정을 추론한다.
   * API 키는 서버 라우트(/api/jev-emotion)에만 있고, 여기서는 크롭 이미지만 보낸다.
   */
  const runJevInference = useCallback(
    async (video: HTMLVideoElement) => {
      if (!jevCanvasRef.current) {
        jevCanvasRef.current = document.createElement('canvas');
      }
      const canvas = jevCanvasRef.current;
      canvas.width = JEV_INPUT_SIZE;
      canvas.height = JEV_INPUT_SIZE;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const crop = computeFaceCrop(video);
      ctx.drawImage(video, crop.sx, crop.sy, crop.size, crop.size, 0, 0, JEV_INPUT_SIZE, JEV_INPUT_SIZE);

      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, 'image/jpeg', 0.9)
      );
      if (!blob) return;

      const form = new FormData();
      form.append('image', blob, 'face.jpg');

      const t0 = performance.now();
      let res: Response;
      try {
        res = await fetch('/api/jev-emotion', {
          method: 'POST',
          body: form,
          signal: AbortSignal.timeout(JEV_CLIENT_TIMEOUT_MS),
        });
      } catch {
        recordJevFailure(); // 네트워크 오류/타임아웃
        return;
      }

      if (res.status === 503) {
        // 서버에 키가 설정돼 있지 않다 → 이 세션 동안 Jev를 끄고 토글도 숨긴다.
        jevDisabledRef.current = true;
        setJevAvailable(false);
        return;
      }
      if (!res.ok) {
        recordJevFailure(); // 429(호출 제한), 502(업스트림 실패), 400 등
        return;
      }

      let data: { probabilities?: number[]; faceVisible?: number };
      try {
        data = await res.json();
      } catch {
        recordJevFailure();
        return;
      }

      // 응답이 오는 사이 엔진이 바뀌었거나 캠이 꺼졌다면 결과를 버린다.
      if (engineRef.current !== 'jev' || !streamRef.current) return;

      const probs = data.probabilities;
      if (!Array.isArray(probs) || probs.length !== 7) {
        recordJevFailure();
        return;
      }

      jevFailuresRef.current = 0;
      setLastJevLatencyMs(Math.round(performance.now() - t0));

      // Jev가 얼굴이 안 보인다고 판단한 프레임은 EMA에 섞지 않는다.
      if (typeof data.faceVisible === 'number' && data.faceVisible < JEV_MIN_FACE_VISIBLE) return;

      // 서버가 CLASS_NAMES 순서의 확률(합 1)로 정규화해서 준다 → 이중 softmax 방지를 위해 반드시 이 함수.
      const result = processModelProbabilities(probs);
      applyEmotionResult(result);
    },
    [applyEmotionResult, computeFaceCrop, recordJevFailure]
  );

  /**
   * 모델이 아직 준비되지 않았을 때 쓰는 대체 분석. 얼굴 영역의 밝기 분포와 프레임
   * 간 변화량만 보는 단순한 휴리스틱이며, 학습된 모델에 비해 정확도가 낮다.
   */
  const runHeuristicAnalysis = useCallback(
    (video: HTMLVideoElement) => {
      if (!canvasRef.current) {
        canvasRef.current = document.createElement('canvas');
      }
      const canvas = canvasRef.current;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return;

      const width = 160;
      const height = 120;
      canvas.width = width;
      canvas.height = height;
      ctx.drawImage(video, 0, 0, width, height);

      const imgData = ctx.getImageData(0, 0, width, height);
      const data = imgData.data;

      // 1. 얼굴 3분할 ROI (Y 10%~55%, X 25%~75%)
      // - 이마/눈썹 영역 (Y 10%~24%)
      // - 눈/볼 영역 (Y 24%~38%)
      // - 입/턱 영역 (Y 38%~55%)
      let totalBrightness = 0;
      let eyebrowBrightness = 0;
      let eyeBrightness = 0;
      let mouthBrightness = 0;
      let leftHalfBrightness = 0;
      let rightHalfBrightness = 0;
      let frameDiffSum = 0;
      let eyebrowCount = 0;
      let eyeCount = 0;
      let mouthCount = 0;

      const prevData = prevFrameDataRef.current;

      const minX = Math.floor(width * 0.25);
      const maxX = Math.floor(width * 0.75);
      const minY = Math.floor(height * 0.10);
      const maxY = Math.floor(height * 0.55);
      const y1 = Math.floor(height * 0.24); // 눈썹 영역 경계
      const y2 = Math.floor(height * 0.38); // 입 영역 경계
      const midX = Math.floor(width * 0.5);

      for (let y = minY; y < maxY; y++) {
        for (let x = minX; x < maxX; x++) {
          const idx = (y * width + x) * 4;
          const r = data[idx];
          const g = data[idx + 1];
          const b = data[idx + 2];
          const gray = 0.299 * r + 0.587 * g + 0.114 * b;

          if (gray < 25 || gray > 248) continue;

          totalBrightness += gray;

          if (y < y1) {
            eyebrowBrightness += gray;
            eyebrowCount++;
          } else if (y < y2) {
            eyeBrightness += gray;
            eyeCount++;
          } else {
            mouthBrightness += gray;
            mouthCount++;
          }

          if (x < midX) leftHalfBrightness += gray;
          else rightHalfBrightness += gray;

          if (prevData) {
            const prevGray = 0.299 * prevData[idx] + 0.587 * prevData[idx + 1] + 0.114 * prevData[idx + 2];
            frameDiffSum += Math.abs(gray - prevGray);
          }
        }
      }

      prevFrameDataRef.current = new Uint8ClampedArray(data);

      const totalPixels = eyebrowCount + eyeCount + mouthCount;
      const avgBrightness = totalPixels > 0 ? totalBrightness / totalPixels : 128;
      const motionScore = totalPixels > 0 ? frameDiffSum / totalPixels : 0;

      const avgEyebrow = eyebrowCount > 0 ? eyebrowBrightness / eyebrowCount : 128;
      const avgEye = eyeCount > 0 ? eyeBrightness / eyeCount : 128;
      const avgMouth = mouthCount > 0 ? mouthBrightness / mouthCount : 128;

      const asymmetry = Math.abs(leftHalfBrightness - rightHalfBrightness) / (totalBrightness + 1);

      // 눈썹 찌푸림 지수 (미간 영역이 어두워질수록 음수 -> 분노)
      const frownRatio = (avgEyebrow - avgEye) / (avgBrightness + 1);

      // 미소 입 모양 지수 (천장 조명 음영 +0.15 정규화 보정)
      const rawMouthRatio = (avgMouth - avgEye) / (avgBrightness + 1);
      const smileRatio = rawMouthRatio + 0.15;

      // Logits order: ['angry', 'disgust', 'fear', 'happy', 'neutral', 'sad', 'surprise']
      const angryLogit = 0.1 + (frownRatio < -0.04 ? 1.4 : 0); // 미간이 어두워지면(찌푸리면) 가산
      const disgustLogit = 0.05 + asymmetry * 0.3;              // 좌우 밝기 차이 반영(고개를 살짝 기울인 경우의 오탐을 줄이도록 가중치를 낮춤)
      const fearLogit = 0.1 + (avgBrightness < 35 ? 0.9 : 0);
      const happyLogit = 0.2 + (smileRatio > 0.05 ? 1.4 : 0);  // 입 주변이 밝아질 때(웃을 때)만 가산
      const neutralLogit = 0.85 - (motionScore > 3.0 || smileRatio > 0.05 || frownRatio < -0.04 ? 0.6 : 0);
      const sadLogit = 0.1 + (smileRatio < -0.15 ? 1.1 : 0);
      const surpriseLogit = 0.1 + (motionScore > 5.0 ? 1.3 : 0) + (smileRatio > 0.12 ? 0.8 : 0);

      const rawLogits: number[] = [
        angryLogit,
        disgustLogit,
        fearLogit,
        happyLogit,
        neutralLogit,
        sadLogit,
        surpriseLogit,
      ];

      const result = processRawLogits(rawLogits);
      applyEmotionResult(result);
    },
    [applyEmotionResult]
  );

  /**
   * 비디오 프레임 분석 루프. ONNX 모델이 준비되면 약 300ms 간격으로 모델 추론을 쓰고,
   * 모델이 아직 로드 중이거나 로드에 실패했다면 휴리스틱 분석으로 대체한다.
   */
  const analyzeFrame = useCallback(() => {
    const video = videoRef.current;
    if (!video || video.paused || video.ended || video.readyState < 2) {
      if (isAnalyzing) {
        animationFrameRef.current = requestAnimationFrame(analyzeFrame);
      }
      return;
    }

    try {
      const modelReady = modelReadyRef.current && modelSessionRef.current;

      // 지금 프레임에서 실제로 쓸 엔진을 정한다.
      const wantsJev = engineRef.current === 'jev' && !jevDisabledRef.current;
      const nextActive: ActiveEmotionEngine = !wantsJev
        ? 'local'
        : Date.now() < jevFallbackUntilRef.current
        ? 'fallback'
        : 'jev';
      if (nextActive !== activeEngineRef.current) {
        // 서로 다른 모델의 확률 분포를 같은 EMA에 섞으면 값이 튀므로 엔진이 바뀔 때마다 리셋.
        activeEngineRef.current = nextActive;
        setActiveEngine(nextActive);
        resetEMA();
        lastInferenceTimeRef.current = 0;
        lastJevRequestTimeRef.current = 0;
      }

      if (nextActive === 'jev' || modelReady) {
        // 얼굴 위치 갱신과 거리 안내는 엔진과 무관하게 호출한다(추론 주기와 분리).
        // 얼굴 탐지는 updateFaceBounds 안에서 약 700ms 간격으로 제한된다.
        updateFaceBounds(video);
        updateFramingHint(computeFaceCrop(video));
      }

      if (nextActive === 'jev') {
        const now = performance.now();
        // Jev 모드에서는 300ms 로컬 추론을 돌리지 않는다(두 분포를 섞지 않음).
        if (!jevInFlightRef.current && now - lastJevRequestTimeRef.current > JEV_INTERVAL_MS) {
          lastJevRequestTimeRef.current = now;
          jevInFlightRef.current = true;
          runJevInference(video).finally(() => {
            jevInFlightRef.current = false;
          });
        }
      } else if (modelReady) {
        const now = performance.now();
        // 표정은 프레임 단위로 바뀌지 않고, FaceMesh와 화면 렌더링도 같은 CPU를 쓰므로
        // 추론은 약 300ms 간격으로 제한한다(간격 값을 바꿔 비교한 실험은 하지 않았다).
        if (!isInferencingRef.current && now - lastInferenceTimeRef.current > 300) {
          lastInferenceTimeRef.current = now;
          isInferencingRef.current = true;
          runModelInference(video).finally(() => {
            isInferencingRef.current = false;
          });
        }
      } else {
        runHeuristicAnalysis(video);
      }
    } catch (e) {
      console.warn('Frame analysis exception:', e);
    }

    if (isAnalyzing) {
      animationFrameRef.current = requestAnimationFrame(analyzeFrame);
    }
  }, [
    isAnalyzing,
    runModelInference,
    runJevInference,
    runHeuristicAnalysis,
    updateFaceBounds,
    updateFramingHint,
    computeFaceCrop,
  ]);

  // 분석 루프 실행
  useEffect(() => {
    if (isAnalyzing) {
      animationFrameRef.current = requestAnimationFrame(analyzeFrame);
    }
    return () => {
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current);
      }
    };
  }, [isAnalyzing, analyzeFrame]);

  // 사용자가 엔진을 바꾸면 실패 카운트/폴백을 초기화한다(EMA 리셋은 분석 루프에서 처리).
  useEffect(() => {
    engineRef.current = engine;
    jevFailuresRef.current = 0;
    jevFallbackUntilRef.current = 0;
  }, [engine]);

  // 서버에 TYPESAFE_API_KEY가 있는지 확인(키가 없으면 503 → 토글을 숨긴다). TypeSafe는 호출하지 않는다.
  useEffect(() => {
    let cancelled = false;
    fetch('/api/jev-emotion', { method: 'GET', cache: 'no-store' })
      .then((res) => {
        if (cancelled) return;
        const ok = res.ok;
        if (!ok) jevDisabledRef.current = true;
        setJevAvailable(ok);
      })
      .catch(() => {
        if (cancelled) return;
        jevDisabledRef.current = true;
        setJevAvailable(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // 비디오 태그가 마운트될 때 스트림 바인딩 보장
  useEffect(() => {
    if (isWebcamActive && streamRef.current && videoRef.current) {
      if (videoRef.current.srcObject !== streamRef.current) {
        videoRef.current.srcObject = streamRef.current;
        videoRef.current.play().catch((e) => console.warn('Video play retry:', e));
      }
    }
  }, [isWebcamActive]);

  // 컴포넌트 언마운트 시 자동 정리
  useEffect(() => {
    return () => {
      stopWebcam();
    };
  }, [stopWebcam]);

  const retryLoadModel = useCallback(() => {
    modelSessionRef.current = null;
    modelReadyRef.current = false;
    setIsModelActive(false);
    setModelLoadError(null);
    loadEmotionModel()
      .then((session) => {
        modelSessionRef.current = session;
        modelReadyRef.current = true;
        setIsModelActive(true);
        setModelLoadError(null);
      })
      .catch((err) => {
        modelReadyRef.current = false;
        setIsModelActive(false);
        const name = err?.name ? `${err.name}: ` : '';
        const message = err?.message ? String(err.message) : String(err);
        setModelLoadError(`${name}${message}`);
      });
  }, []);

  return {
    videoRef,
    isWebcamActive,
    permissionError,
    currentResult,
    startWebcam,
    stopWebcam,
    facingMode,
    toggleFacingMode,
    stream: streamRef.current,
    isModelActive,
    modelLoadError,
    retryLoadModel,
    activeEngine,
    lastJevLatencyMs,
    jevAvailable,
    framingHint,
  };
}
