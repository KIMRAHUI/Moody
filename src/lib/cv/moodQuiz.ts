import { EmotionLabel } from '../music/types';
import { CLASS_NAMES, EmotionResult, computeValenceEnergy } from './onnxInference';

/**
 * 카메라만으로는 표정을 정확히 읽기 어려운 경우(각도, 조명, 사람마다 다른 표정 습관 등)가
 * 있어서, 기분을 직접 묻지 않고 간접적으로 유추할 수 있는 짧은 객관식 질문 3개를
 * 추가로 받아 카메라 결과와 합산(blend)한다.
 * 질문에 하나도 답하지 않았으면 quizResult는 null이고, 이 경우 카메라 결과만 쓴다.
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

// 선택지별 점수는 직관으로 정한 값이다. 실제 사용자 데이터로 검증하거나 보정하지 않았다.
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

/**
 * 선택한 답변의 점수를 감정별로 합산해 확률 분포로 바꾼다.
 * 아무 답변도 선택하지 않았다면 null을 반환한다.
 */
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

  // 점수가 0인 감정도 확률이 0이 되지 않도록 작은 값을 더한다.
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

// 카메라 55 : 질문 45. 질문은 카메라를 보조하는 용도라 카메라를 조금 더 크게 두었다.
// 이 비율은 경험적으로 정한 값이며, 값을 바꿔 비교하거나 사용자 데이터로 보정하지 않았다.
export const CAM_BLEND_WEIGHT = 0.55;
export const QUIZ_BLEND_WEIGHT = 1 - CAM_BLEND_WEIGHT;

/**
 * 카메라 결과와 질문 결과를 확률 단위로 가중 합산한다. 한쪽만 있으면 그 결과를 그대로 반환한다.
 * 두 확률 분포의 가중 평균이므로 합은 이미 1이고, 아래의 재정규화는 부동소수점 오차를 보정한다.
 */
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
