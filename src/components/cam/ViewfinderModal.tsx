'use client';

import React from 'react';
import { Camera, ShieldCheck, RefreshCw, Sparkles } from 'lucide-react';
import { EmotionResult } from '@/lib/cv/onnxInference';
import { EmotionLabel } from '@/lib/music/types';
import { MOOD_QUIZ_QUESTIONS, computeQuizEmotionResult, blendEmotionResults } from '@/lib/cv/moodQuiz';
import type { ActiveEmotionEngine, EmotionEngine, FramingHint } from '@/lib/cv/useWebcamEmotion';

interface ViewfinderModalProps {
  isOpen: boolean;
  onClose: () => void;
  videoRef?: React.RefObject<HTMLVideoElement>;
  stream?: MediaStream | null;
  currentEmotion?: EmotionLabel;
  currentResult?: EmotionResult | null;
  isWebcamActive?: boolean;
  permissionError?: string | null;
  // ONNX 모델 로드 및 활성화 상태 (false 시 휴리스틱 모드 폴백)
  isModelActive?: boolean;
  modelLoadError?: string | null;
  onRetryLoadModel?: () => void;
  facingMode?: 'user' | 'environment';
  onToggleFacingMode?: () => void;
  onStartWebcam?: () => void;
  onStopWebcam?: () => void;
  onApplyEmotion?: (emotion: EmotionLabel) => void;
  // ── TypeSafe Jev 옵션 엔진 ──
  emotionEngine?: EmotionEngine;
  onChangeEngine?: (engine: EmotionEngine) => void;
  /** 처음 JEV를 켤 때 동의 모달을 띄울지 판단 */
  jevConsentGiven?: boolean;
  onJevConsent?: () => void;
  activeEngine?: ActiveEmotionEngine;
  jevLatencyMs?: number | null;
  /** 서버에 TYPESAFE_API_KEY가 없으면 false → 토글을 숨긴다 */
  jevAvailable?: boolean | null;
  framingHint?: FramingHint;
}

const EMOTION_KOREAN_MAP: Record<EmotionLabel, string> = {
  happy: '행복함',
  sad: '슬픔',
  angry: '분노',
  neutral: '차분함',
  surprise: '놀람',
  fear: '두려움',
  disgust: '멜로우',
};

export const ViewfinderModal: React.FC<ViewfinderModalProps> = ({
  isOpen,
  onClose,
  videoRef,
  stream,
  currentEmotion = 'neutral',
  currentResult,
  isWebcamActive = false,
  permissionError,
  isModelActive = false,
  modelLoadError,
  onRetryLoadModel,
  facingMode = 'user',
  onToggleFacingMode,
  onStartWebcam,
  onStopWebcam,
  onApplyEmotion,
  emotionEngine = 'local',
  onChangeEngine,
  jevConsentGiven = false,
  onJevConsent,
  activeEngine = 'local',
  jevLatencyMs = null,
  jevAvailable = null,
  framingHint = 'ok',
}) => {
  const modalVideoRef = React.useRef<HTMLVideoElement | null>(null);

  // [모바일] 미리보기 상자를 실제 영상 비율에 맞춘다. 예전엔 16:9 가로 상자에 object-cover로
  // 채워서, 휴대폰 세로 영상(예: 720x1280)은 세로 방향으로 약 42%만 보여 얼굴이 확대돼 보였다.
  const [videoSize, setVideoSize] = React.useState<{ w: number; h: number } | null>(null);
  const syncVideoSize = React.useCallback(() => {
    const v = modalVideoRef.current;
    if (v && v.videoWidth > 0 && v.videoHeight > 0) {
      setVideoSize((prev) =>
        prev && prev.w === v.videoWidth && prev.h === v.videoHeight
          ? prev
          : { w: v.videoWidth, h: v.videoHeight }
      );
    }
  }, []);
  const isPortraitVideo = !!videoSize && videoSize.h > videoSize.w;
  const previewStyle: React.CSSProperties = videoSize
    ? isPortraitVideo
      ? { aspectRatio: `${videoSize.w} / ${videoSize.h}`, height: 'min(45vh, 420px)', maxWidth: '100%' }
      : { aspectRatio: `${videoSize.w} / ${videoSize.h}`, width: '100%', maxHeight: '45vh' }
    : { aspectRatio: '4 / 3', width: '100%', maxHeight: '45vh' };

  // JEV 첫 사용 동의 모달
  const [showJevConsent, setShowJevConsent] = React.useState(false);
  const handleSelectEngine = (next: EmotionEngine) => {
    if (!onChangeEngine || next === emotionEngine) return;
    if (next === 'jev' && !jevConsentGiven) {
      setShowJevConsent(true);
      return;
    }
    onChangeEngine(next);
  };
  const usingJev = activeEngine === 'jev';

  // 모바일 환경 감지 (카메라 전/후면 전환 버튼 노출 여부 제어)
  const [isMobile, setIsMobile] = React.useState(false);

  React.useEffect(() => {
    if (typeof window !== 'undefined') {
      const mobileCheck =
        /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent) ||
        ('ontouchstart' in window && navigator.maxTouchPoints > 0);
      setIsMobile(mobileCheck);
    }
  }, []);

  // 보조 감정 퀴즈 응답 상태 (질문 ID -> 선택 옵션 ID)
  const [quizAnswers, setQuizAnswers] = React.useState<Record<string, string>>({});

  React.useEffect(() => {
    if (isOpen && !isWebcamActive && onStartWebcam) {
      onStartWebcam();
    }
  }, [isOpen, isWebcamActive, onStartWebcam]);

  React.useEffect(() => {
    if (isOpen && isWebcamActive && modalVideoRef.current) {
      const activeStream = stream || videoRef?.current?.srcObject as MediaStream | null;
      if (activeStream && modalVideoRef.current.srcObject !== activeStream) {
        modalVideoRef.current.srcObject = activeStream;
        modalVideoRef.current.play().catch((e) => console.warn('Modal video stream play error:', e));
      }
    }
  }, [isOpen, isWebcamActive, stream, videoRef]);

  if (!isOpen) return null;

  // 비디오 추론 결과와 보조 퀴즈 응답을 종합한 최종 감정 분석
  const quizResult = computeQuizEmotionResult(quizAnswers);
  const blendedResult = blendEmotionResults(currentResult ?? null, quizResult);

  const activeEmotion = blendedResult?.dominantEmotion || currentEmotion;
  const probabilities = blendedResult?.probabilities;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 pt-16 pb-20 sm:p-4 select-none">
      {/* 배경 오버레이 */}
      <div
        onClick={onClose}
        className="absolute inset-0 bg-black/40 backdrop-blur-md"
      />

      {/* 모달 컨테이너 */}
      <div className="relative w-full max-w-[340px] sm:max-w-sm max-h-[72vh] sm:max-h-[88vh] overflow-y-auto rounded-3xl border border-white/35 bg-white/20 p-3.5 sm:p-6 text-white shadow-[0_25px_60px_0_rgba(0,0,0,0.4)] backdrop-blur-2xl [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {/* 닫기 버튼 */}
        <button
          onClick={onClose}
          aria-label="닫기"
          className="absolute right-3.5 top-3.5 sm:right-4 sm:top-4 z-10 flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center rounded-full border border-white/30 bg-white/15 text-xs sm:text-sm text-white/80 transition hover:bg-white/30 hover:text-white cursor-pointer"
        >
          ✕
        </button>

        {/* 상단 카메라 아이콘 */}
        <div className="mb-2 flex items-center justify-center">
          <div className="flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-full border border-white/30 bg-white/15 text-white shadow-inner">
            <Camera className="h-3.5 h-3.5 sm:h-4 sm:h-4 animate-pulse" />
          </div>
        </div>

        {/* 권한 오류 안내 */}
        {permissionError && (
          <div className="mb-3 p-3 rounded-2xl bg-red-500/20 border border-red-400/40 text-xs text-red-200 leading-relaxed font-bold">
            {permissionError}
          </div>
        )}

        {/* 실시간 캔버스/비디오 영역 */}
        <div
          className="relative mx-auto rounded-2xl bg-black/70 overflow-hidden border border-white/30 flex items-center justify-center shadow-inner mb-3"
          style={previewStyle}
        >
          {isWebcamActive ? (
            <video
              ref={modalVideoRef}
              autoPlay
              playsInline
              muted
              onLoadedMetadata={syncVideoSize}
              onResize={syncVideoSize}
              className="w-full h-full object-cover transform -scale-x-100"
            />
          ) : (
            <div className="flex flex-col items-center justify-center p-6 text-center text-white/80 space-y-2">
              <Camera className="w-10 h-10 text-white/90 animate-bounce" />
              <p className="text-xs font-semibold text-white/90">
                카메라가 꺼져 있습니다.
              </p>
              {onStartWebcam && (
                <button
                  onClick={onStartWebcam}
                  className="px-4 py-2 bg-white/20 hover:bg-white/35 rounded-xl border border-white/30 text-xs font-bold text-white transition-all cursor-pointer shadow-md"
                >
                  캠 연결 및 시작하기
                </button>
              )}
            </div>
          )}

          {/* 얼굴 위치 가이드 타원 */}
          {isWebcamActive && (
            <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
              <div
                className={`${isPortraitVideo ? 'h-[55%]' : 'h-[64%]'} aspect-[3/4] rounded-[50%] border-2 border-dashed ${
                  framingHint === 'ok' ? 'border-teal-300/60' : 'border-amber-300/80'
                }`}
              />
            </div>
          )}

          {/* 캠코더 오버레이 그래픽 */}
          {isWebcamActive && (
            <div className="absolute inset-0 pointer-events-none p-2.5 flex flex-col justify-between border border-white/20">
              <div className="flex items-center justify-between text-[10px] font-mono font-bold bg-black/60 backdrop-blur-sm px-2.5 py-1 rounded-lg border border-white/20">
                <span className="flex items-center gap-1.5 text-red-400">
                  <span className="w-2 h-2 rounded-full bg-red-500 animate-ping" />
                  {usingJev ? 'REC · CLOUD' : 'REC ON-DEVICE'}
                </span>
                <span className="text-white font-black uppercase">
                  MOOD: {activeEmotion}
                </span>
              </div>
            </div>
          )}
        </div>

        {/* 얼굴 인식 가이드 문구 (너무 가깝거나 얼굴을 못 찾으면 안내로 바뀜) */}
        {isWebcamActive &&
          (framingHint === 'ok' ? (
            <p className="mb-3 -mt-1 text-center text-[9px] text-white/60 leading-snug">
              점선 타원 안에 얼굴이 꽉 차게 거리를 맞추면 인식 정확도가 더 안정적이에요.
            </p>
          ) : (
            <p
              role="status"
              className="mb-3 -mt-1 text-center text-[10px] font-bold text-amber-200 leading-snug"
            >
              {framingHint === 'tooClose'
                ? '휴대폰을 조금만 멀리 들어주세요'
                : '얼굴이 화면 가운데 오도록 맞춰주세요'}
            </p>
          ))}

        {/* 분석 모델 선택 (서버에 Jev 키가 있을 때만 노출) */}
        {isWebcamActive && onChangeEngine && jevAvailable === true && (
          <div className="mb-3 flex items-center justify-center">
            <div
              role="radiogroup"
              aria-label="표정 분석 모델"
              className="inline-flex rounded-full border border-white/25 bg-black/30 p-0.5 text-[10px] font-bold"
            >
              {(
                [
                  // 사용자에게는 외부 모델 이름을 노출하지 않는다: 로컬 모델 = Beta, 외부 모델 = Moody
                  { id: 'local', label: 'Beta' },
                  { id: 'jev', label: 'Moody' },
                ] as const
              ).map((opt) => {
                const selected = emotionEngine === opt.id;
                return (
                  <button
                    key={opt.id}
                    role="radio"
                    aria-checked={selected}
                    onClick={() => handleSelectEngine(opt.id)}
                    className={`px-3 py-1 rounded-full transition-all cursor-pointer ${
                      selected ? 'bg-white/30 text-white shadow' : 'text-white/60 hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* AI 추론 상태 배지 (Beta = 기기 내 모델. Moody 모드로 분석 중일 때는 아래 엔진 배지만 표시) */}
        {isWebcamActive && !usingJev && (
          <div
            className={`mb-3 flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-[10px] font-bold w-fit mx-auto ${
              isModelActive
                ? 'bg-emerald-500/20 border-emerald-400/40 text-emerald-200'
                : 'bg-amber-500/20 border-amber-400/40 text-amber-200'
            }`}
            title={!isModelActive && modelLoadError ? modelLoadError : undefined}
          >
            <span className={`w-1.5 h-1.5 rounded-full ${isModelActive ? 'bg-emerald-400' : 'bg-amber-400 animate-pulse'}`} />
            <span>{isModelActive ? 'Beta 분석 중' : '모델 로딩 중 / 임시 분석 모드'}</span>
          </div>
        )}

        {/* 분석 엔진 상태 (JEV 선택 시) */}
        {isWebcamActive && emotionEngine === 'jev' && jevAvailable !== false && (
          <div
            className={`-mt-1.5 mb-3 flex items-center gap-1.5 px-3 py-1 rounded-full border text-[10px] font-bold w-fit mx-auto ${
              activeEngine === 'jev'
                ? 'bg-sky-500/20 border-sky-400/40 text-sky-100'
                : 'bg-amber-500/20 border-amber-400/40 text-amber-100'
            }`}
          >
            {activeEngine === 'jev'
              ? `Moody 분석 중${jevLatencyMs != null ? ` · ${jevLatencyMs}ms` : ' · 연결 중'}`
              : 'Moody 연결 불가 · Beta로 분석 중'}
          </div>
        )}

        {/* 모델 로드 오류 시 재시도 안내 */}
        {isWebcamActive && !isModelActive && modelLoadError && (
          <div className="mb-3 p-2.5 rounded-xl bg-black/50 border border-amber-400/30 text-[10px] font-mono text-amber-100/90 leading-snug break-all select-text space-y-2">
            <div>{modelLoadError}</div>
            {onRetryLoadModel && (
              <button
                onClick={onRetryLoadModel}
                className="w-full py-1.5 px-3 bg-amber-500/30 hover:bg-amber-500/50 border border-amber-400/40 rounded-xl text-[10px] font-bold text-amber-100 transition-all cursor-pointer shadow-md"
              >
                AI 모델 다시 로드 시도
              </button>
            )}
          </div>
        )}

        {/* 보조 감정 측정 퀴즈 */}
        {isWebcamActive && (
          <div className="mb-3 p-3 rounded-2xl bg-white/10 border border-white/20 space-y-2.5">
            <p className="text-[9px] font-bold text-white/70 leading-snug">
              캠이 헷갈려 할 때를 대비한 보조 질문이에요 (안 골라도 괜찮아요)
            </p>
            {MOOD_QUIZ_QUESTIONS.map((q) => (
              <div key={q.id}>
                <p className="text-[9px] text-white/60 mb-1">{q.question}</p>
                <div className="flex flex-wrap gap-1.5">
                  {q.options.map((opt) => {
                    const isSelected = quizAnswers[q.id] === opt.id;
                    return (
                      <button
                        key={opt.id}
                        onClick={() =>
                          setQuizAnswers((prev) => ({
                            ...prev,
                            [q.id]: prev[q.id] === opt.id ? '' : opt.id,
                          }))
                        }
                        className={`px-2.5 py-1 rounded-full border text-[9px] font-bold transition-all cursor-pointer ${
                          isSelected
                            ? 'bg-teal-400/30 border-teal-300/60 text-teal-100'
                            : 'bg-white/10 border-white/20 text-white/70 hover:bg-white/20'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* 실시간 감정 확률 신뢰도 바 */}
        {isWebcamActive && probabilities && (
          <div className="mb-3 p-3 rounded-2xl bg-white/10 border border-white/20 space-y-2 text-xs">
            <div className="flex items-center justify-between font-bold text-white">
              <span>감지된 표정:</span>
              <span className="text-teal-200 font-extrabold text-sm">
                {EMOTION_KOREAN_MAP[activeEmotion] || activeEmotion}
              </span>
            </div>

            <div className="w-full bg-white/15 h-2 rounded-full overflow-hidden border border-white/20">
              <div
                className="bg-teal-400 h-full transition-all duration-300 rounded-full"
                style={{ width: `${Math.round((probabilities[activeEmotion] || 0.5) * 100)}%` }}
              />
            </div>
          </div>
        )}

        {/* 액션 컨트롤 버튼 */}
        <div className="space-y-2">
          {isWebcamActive && isMobile && onToggleFacingMode && (
            <button
              onClick={onToggleFacingMode}
              className="w-full py-2.5 bg-white/10 hover:bg-white/20 font-bold rounded-2xl transition-all text-white text-xs cursor-pointer border border-white/20 flex items-center justify-center gap-1.5"
            >
              <RefreshCw className="w-3.5 h-3.5 text-teal-300" />
              <span>{facingMode === 'environment' ? '전면(셀카) 카메라로 전환' : '후면(메인) 카메라로 전환'}</span>
            </button>
          )}

          {isWebcamActive && onApplyEmotion && (
            <button
              onClick={() => onApplyEmotion(activeEmotion)}
              className="w-full py-3 sm:py-3.5 bg-white/25 hover:bg-white/35 text-white font-extrabold rounded-2xl shadow-lg backdrop-blur-xl transition-all text-xs cursor-pointer border border-white/40 flex items-center justify-center gap-1.5 active:scale-95"
            >
              <Sparkles className="w-4 h-4 text-teal-300" />
              <span>이 표정({EMOTION_KOREAN_MAP[activeEmotion]})으로 음악 추천 받기</span>
            </button>
          )}

          {isWebcamActive && onStopWebcam ? (
            <button
              onClick={() => {
                onStopWebcam();
                onClose();
              }}
              className="w-full py-2.5 bg-red-600/30 hover:bg-red-600/50 font-bold rounded-2xl transition-all text-red-100 text-xs cursor-pointer border border-red-400/40"
            >
              웹캠 완전히 종료하기
            </button>
          ) : (
            !isWebcamActive &&
            onStartWebcam && (
              <button
                onClick={onStartWebcam}
                className="w-full py-3 sm:py-3.5 bg-white/25 hover:bg-white/35 text-white font-extrabold rounded-2xl shadow-lg backdrop-blur-xl transition-all text-xs cursor-pointer border border-white/40 flex items-center justify-center gap-1.5 active:scale-95"
              >
                <Camera className="w-4 h-4" />
                <span>웹캠 연결 및 분석 시작</span>
              </button>
            )
          )}
        </div>

        {/* 온디바이스 개인정보 보호 안내 */}
        <div className="mt-3 flex items-start gap-2 bg-white/10 border border-white/20 rounded-2xl p-2.5 text-[10px] text-white/80 backdrop-blur-md">
          <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
          <p>
            {usingJev
              ? 'Moody 모드: 얼굴 부분만 잘라낸 작은 이미지(320px)를 약 1.5초마다 외부 AI 분석 서비스로 보내 분석합니다. 이 앱은 분석에 쓴 이미지를 저장하지 않습니다.'
              : '영상 데이터는 서버로 전송되거나 저장되지 않으며 사용자 디바이스 내부에서만 추론됩니다.'}
          </p>
        </div>

        {/* Moody(외부 모델) 첫 사용 동의 모달 */}
        {showJevConsent && (
          <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
            <div className="absolute inset-0 bg-black/60" onClick={() => setShowJevConsent(false)} />
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="jev-consent-title"
              className="relative w-full max-w-[320px] rounded-3xl border border-white/30 bg-neutral-900/90 p-5 text-white shadow-2xl backdrop-blur-xl space-y-3"
            >
              <h3 id="jev-consent-title" className="text-sm font-extrabold">
                Moody 모드를 켤까요?
              </h3>
              <p className="text-[11px] leading-relaxed text-white/80">
                Moody 모드는 얼굴 사진(얼굴 부분만, 320px)을 약 1.5초마다 외부 AI 분석 서비스로 보내
                표정을 분석해요. 이 앱은 분석에 쓴 사진을 저장하지 않아요. 연결이 불안정하면 자동으로
                Beta로 돌아가요.
              </p>
              <div className="flex gap-2 pt-1">
                <button
                  onClick={() => setShowJevConsent(false)}
                  className="flex-1 py-2 rounded-2xl border border-white/25 bg-white/10 hover:bg-white/20 text-xs font-bold cursor-pointer"
                >
                  Beta 유지
                </button>
                <button
                  onClick={() => {
                    setShowJevConsent(false);
                    onJevConsent?.();
                    onChangeEngine?.('jev');
                  }}
                  className="flex-1 py-2 rounded-2xl border border-sky-300/50 bg-sky-500/40 hover:bg-sky-500/60 text-xs font-extrabold cursor-pointer"
                >
                  동의하고 켜기
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

