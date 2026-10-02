import { EmotionLabel } from '../music/types';
import { CLASS_NAMES, EmotionResult, computeValenceEnergy } from './onnxInference';

/**
 * 캠(얼굴 인식) 하나만으로는 표정을 제대로 못 잡는 상황(각도, 조명, 사람마다 다른
 * 표정 습관 등)이 있어서, "지금 기분이 어때?"를 직접 묻지 않고 간접적으로 유추할 수
 * 있는 짧은 객관식 질문 2~3개를 추가로 받아 캠 결과와 합산(blend)한다.
 * 질문에 아직 하나도 안 답했으면 quizResult는 null이고, 이 경우 캠 결과만 그대로 쓴다.
 */

export interface MoodQuizOption {
  id: string;
  label: string;
  scores: Partial<Record<EmotionLabel, number>>;
}

export interface MoodQuizQuestion {
  id: string;
  question: string;
  options: MoodQuizOption[];
}

export const MOOD_QUIZ_QUESTIONS: MoodQuizQuestion[] = [
  {
    id: 'activity',
    question: '방금 뭐 하고 있었어?',
    options: [
      { id: 'activity_fun', label: '재밌는 거 보고 있었어', scores: { happy: 2, surprise: 0.5 } },
      { id: 'activity_blank', label: '그냥 멍 때리고 있었어', scores: { neutral: 2 } },
      { id: 'activity_annoyed', label: '짜증나는 일 처리 중이었어', scores: { angry: 2, disgust: 0.5 } },
      { id: 'activity_tired', label: '하기 싫은 일 억지로 하고 있었어', scores: { sad: 1.5, fear: 0.5 } },
    ],
  },
  {
    id: 'condition',
    question: '지금 컨디션(에너지)은 어때?',
    options: [
      { id: 'condition_high', label: '팔팔하고 들떠 있어', scores: { happy: 1, surprise: 1.5 } },
      { id: 'condition_calm', label: '그냥 편안해', scores: { neutral: 2 } },
      { id: 'condition_anxious', label: '괜히 초조하고 불안해', scores: { fear: 2, surprise: 0.5 } },
      { id: 'condition_low', label: '나른하고 축 처져 있어', scores: { sad: 2 } },
    ],
  },
  {
    id: 'weather',
    question: '오늘 하루를 날씨로 표현하면?',
    options: [
      { id: 'weather_sunny', label: '맑음', scores: { happy: 2 } },
      { id: 'weather_rainy', label: '비/흐림', scores: { sad: 2 } },
      { id: 'weather_stormy', label: '천둥번개', scores: { angry: 2 } },
      { id: 'weather_calm', label: '잔잔한 흐림', scores: { neutral: 1.5, fear: 0.3 } },
    ],
  },
];

export function computeQuizEmotionResult(
  selectedOptionIds: Record<string, string>
): EmotionResult | null {
  const hasAnyAnswer = Object.values(selectedOptionIds).some(Boolean);
  if (!hasAnyAnswer) return null;

  const rawScores: Record<EmotionLabel, number> = {
    angry: 0,
    disgust: 0,
    fear: 0,
    happy: 0,
    neutral: 0,
    sad: 0,
    surprise: 0,
  };

  for (const question of MOOD_QUIZ_QUESTIONS) {
    const selectedOptionId = selectedOptionIds[question.id];
    if (!selectedOptionId) continue;
    const option = question.options.find((o) => o.id === selectedOptionId);
    if (!option) continue;
    for (const key of Object.keys(option.scores) as EmotionLabel[]) {
      rawScores[key] += option.scores[key] ?? 0;
    }
  }

  const EPSILON = 0.05;
  const scoredArray = CLASS_NAMES.map((label) => rawScores[label] + EPSILON);
  const sum = scoredArray.reduce((a, b) => a + b, 0) || 1;
  const probsArray = scoredArray.map((v) => v / sum);

  const probMap = CLASS_NAMES.reduce((acc, label, idx) => {
    acc[label] = probsArray[idx];
    return acc;
  }, {} as Record<EmotionLabel, number>);

  let maxIdx = 0;
  let maxVal = probsArray[0];
  probsArray.forEach((v, idx) => {
    if (v > maxVal) {
      maxVal = v;
      maxIdx = idx;
    }
  });

  const { valence, energy } = computeValenceEnergy(probMap);

  return {
    dominantEmotion: CLASS_NAMES[maxIdx] || 'neutral',
    probabilities: probMap,
    valence,
    energy,
  };
}

export const CAM_BLEND_WEIGHT = 0.55;
export const QUIZ_BLEND_WEIGHT = 1 - CAM_BLEND_WEIGHT;

export function blendEmotionResults(
  camResult: EmotionResult | null,
  quizResult: EmotionResult | null
): EmotionResult | null {
  if (!camResult && !quizResult) return null;
  if (!camResult) return quizResult;
  if (!quizResult) return camResult;

  const blendedProbs = CLASS_NAMES.reduce((acc, label) => {
    acc[label] =
      camResult.probabilities[label] * CAM_BLEND_WEIGHT +
      quizResult.probabilities[label] * QUIZ_BLEND_WEIGHT;
    return acc;
  }, {} as Record<EmotionLabel, number>);

  const sum = CLASS_NAMES.reduce((acc, label) => acc + blendedProbs[label], 0) || 1;
  CLASS_NAMES.forEach((label) => {
    blendedProbs[label] = blendedProbs[label] / sum;
  });

  let maxLabel: EmotionLabel = CLASS_NAMES[0];
  let maxVal = blendedProbs[maxLabel];
  CLASS_NAMES.forEach((label) => {
    if (blendedProbs[label] > maxVal) {
      maxVal = blendedProbs[label];
      maxLabel = label;
    }
  });

  const { valence, energy } = computeValenceEnergy(blendedProbs);

  return {
    dominantEmotion: maxLabel,
    probabilities: blendedProbs,
    valence,
    energy,
  };
}
