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

interface UseWebcamEmotionOptions {
  onEmotionDetected?: (result: EmotionResult) => void;
  autoSwitchEmotion?: boolean;
}

export function useWebcamEmotion(options: UseWebcamEmotionOptions = {}) {
  const { onEmotionDetected, autoSwitchEmotion = true } = options;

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

  /**
   * 웹캠 스트림 켜기 (전면 'user' / 후면 'environment' 지원)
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

      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 640 },
          height: { ideal: 480 },
          facingMode: modeToUse,
        },
        audio: false,
      });

      streamRef.current = stream;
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
   * 웹캠 스트림 끄기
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
   * 새 분석 결과를 반영하고, 감정이 2프레임 연속 안정적으로 감지되면
   * 상위 컴포넌트로 즉시 알려준다. 휴리스틱/모델 두 분석 경로가 공통으로 사용한다.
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

        // 웹캠 원본 프레임(보통 640x480, 4:3 비율)을 그대로 정사각형 224x224에
        // 욱여넣으면 얼굴이 세로로 눌린 비율로 들어가면서 모델 예측이 크게 틀어진다.
        // 반드시 프레임 정중앙을 정사각형으로 먼저 잘라낸 뒤(letterbox 없이) 리사이즈한다.
        const vw = video.videoWidth || 640;
        const vh = video.videoHeight || 480;
        const fullCropSize = Math.min(vw, vh);
        const fullSx = (vw - fullCropSize) / 2;
        const fullSy = (vh - fullCropSize) / 2;

        // [중요] 화면 정중앙을 고정 비율로 자르는 방식은 앉은 위치/카메라 거리가
        // 바뀔 때마다 얼굴이 크롭 밖으로 밀리거나 옷/배경이 너무 많이 섞여 예측이
        // 계속 흔들렸다. 그래서 이제 FaceMesh로 매 프레임(약 700ms 간격) 실제 얼굴
        // 위치를 찾아 그 위치 기준으로 정사각형 크롭을 계산한다. 얼굴을 아직 못
        // 찾았을 때(로딩 중/실패, 첫 프레임 등)만 예전에 실측 검증했던 고정 비율로 폴백한다.
        const faceDetectNow = Date.now();
        if (
          faceMeshRef.current &&
          !faceDetectInFlightRef.current &&
          faceDetectNow - lastFaceDetectTimeRef.current > 700
        ) {
          lastFaceDetectTimeRef.current = faceDetectNow;
          faceDetectInFlightRef.current = true;
          detectFaceBounds(faceMeshRef.current, video)
            .then((bounds) => {
              // 이번 프레임에서 얼굴을 못 찾았어도 바로 폴백하지 않고 마지막으로
              // 찾은 위치를 유지한다(순간적으로 고개를 돌리는 정도로 크롭이 확 튀지 않게).
              if (bounds) {
                lastFaceBoundsRef.current = bounds;
              }
            })
            .finally(() => {
              faceDetectInFlightRef.current = false;
            });
        }

        let cropSize: number;
        let sx: number;
        let sy: number;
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
          // [중요] 코랩 학습 코드(moodV2.ipynb)를 직접 열어 실제 전처리를 확인해보니,
          // 학습에 쓴 FER-2013 데이터셋 사진은 애초에 "얼굴만 꽉 차게" 이미 잘려있는
          // 상태로 Resize((224,224))만 적용됐다 — 즉 모델은 얼굴 주변 여백이 거의 없는
          // 이미지로 학습됐다. 랜드마크 윤곽이 이마 위/턱 아래를 살짝 덜 포함하는 경향은
          // 있지만, 예전 1.6배는 그 보정치고는 너무 커서 학습 데이터보다 배경/옷/어깨가
          // 훨씬 많이 섞여 들어갔다. 학습 데이터 분포에 더 가깝게 맞추기 위해 축소.
          const rawSize = Math.max(faceWidthPx, faceHeightPx) * 1.25;
          const clampedSize = Math.min(rawSize, fullCropSize);
          let boxSx = faceCxPx - clampedSize / 2;
          let boxSy = faceCyPx - clampedSize / 2;
          boxSx = Math.max(0, Math.min(boxSx, vw - clampedSize));
          boxSy = Math.max(0, Math.min(boxSy, vh - clampedSize));
          cropSize = clampedSize;
          sx = boxSx;
          sy = boxSy;
        } else {
          // 폴백: 사용자가 보내준 실제 모델 입력 이미지로 검증했던 고정 비율 크롭
          // (좌측 26.8%, 상단 8.9% 지점부터 가로/세로 52%만).
          cropSize = fullCropSize * 0.52;
          sx = fullSx + fullCropSize * 0.268;
          sy = fullSy + fullCropSize * 0.089;
        }
        ctx.drawImage(video, sx, sy, cropSize, cropSize, 0, 0, MODEL_INPUT_SIZE, MODEL_INPUT_SIZE);
        const imageData = ctx.getImageData(0, 0, MODEL_INPUT_SIZE, MODEL_INPUT_SIZE);

        // 이 ONNX 모델은 그래프 안에 Softmax가 이미 포함돼 있어 출력이 이미 확률이다.
        // processRawLogits(softmax 재적용)를 쓰면 이중 softmax로 확신도가 뭉개져서
        // 웃고 있어도 neutral/sad로 잘못 나오는 문제가 생기므로 반드시 이 함수를 써야 한다.
        const modelProbs = await runEmotionModel(session, imageData);
        const result = processModelProbabilities(modelProbs);
        applyEmotionResult(result);
      } catch (e) {
        console.warn('ONNX 모델 추론 예외(다음 프레임은 휴리스틱으로 폴백):', e);
      }
    },
    [applyEmotionResult]
  );

  /**
   * 모델이 아직 준비되지 않았을 때 사용하는 랜드마크 밝기 기반 경량 휴리스틱 추론
   * (Edge AI Feature Detection) — 기존 방식 그대로 유지.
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
      const angryLogit = 0.1 + (frownRatio < -0.04 ? 1.4 : 0); // 인상 쓰면 미간 좁혀짐 -> 분노 1.5
      const disgustLogit = 0.05 + asymmetry * 0.3;              // 고개 까딱 오작동 제거
      const fearLogit = 0.1 + (avgBrightness < 35 ? 0.9 : 0);
      const happyLogit = 0.2 + (smileRatio > 0.05 ? 1.4 : 0);  // 웃어서 입/볼 들려야만 행복함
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
   * 비디오 프레임 분석 루프. 실제 ONNX 모델이 준비되면(약 300ms 간격으로) 모델 추론을
   * 우선 사용하고, 모델이 아직 로드 중이거나 실패했다면 휴리스틱 분석으로 폴백한다.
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

      if (modelReady) {
        const now = performance.now();
        // MobileNetV3 wasm 추론은 매 프레임(60fps) 돌리기엔 무거우므로 약 300ms 간격으로 제한.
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
  }, [isAnalyzing, runModelInference, runHeuristicAnalysis]);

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
  };
}
