import { NextRequest, NextResponse } from 'next/server';
import { EmotionLabel } from '@/lib/music/types';

/**
 * LLM 호출 실패 시 사용하는 감정별 사전 정의 폴백 템플릿 문구.
 * 이모지 없이, 닉네임을 넣어 사용자에게 말을 거는 듯한 친숙한 톤으로 작성한다.
 * 기분이 좋을 땐 함께 기뻐해주고, 안 좋을 땐 다독여주는 위로의 뉘앙스를 담는다.
 */
const FALLBACK_COMMENT_TEMPLATES: Record<EmotionLabel, (name: string) => string[]> = {
  happy: (name) => [
    `${name}님이 기분이 좋으면 저도 덩달아 기분이 좋아져요! 그 기분 이어갈 신나는 곡들을 골라봤어요`,
    `오늘 유독 밝아 보이시는데요? ${name}님의 좋은 기운에 저도 힘이 나요, 신나는 음악 준비했어요`,
  ],
  sad: (name) => [
    `${name}님, 마음이 조금 무거우신가요. 제가 곁에서 다독여드릴게요. 따뜻한 선율 들어보세요`,
    `힘든 하루였다면 잠시 쉬어가도 괜찮아요. ${name}님을 위해 편안한 곡을 골라봤어요`,
  ],
  angry: (name) => [
    `${name}님, 답답한 마음 이 음악으로 시원하게 풀어보세요. 제가 응원할게요`,
    `속상한 일이 있으셨나 봐요. ${name}님 기분이 풀리시도록 시원한 곡들을 준비했어요`,
  ],
  neutral: (name) => [
    `${name}님의 차분한 오늘, 저도 함께 편안하게 있을게요. 잔잔한 음악 들어보세요`,
    `조용히 집중하거나 쉬어가기 좋은 시간이네요. ${name}님을 위한 차분한 선곡이에요`,
  ],
  surprise: (name) => [
    `${name}님, 오늘 뭔가 특별한 일이 있으셨나요? 그 설렘에 어울리는 곡들을 준비했어요`,
    `두근두근한 하루였나 봐요. ${name}님의 기분에 맞춰 신선한 음악을 골라봤어요`,
  ],
  fear: (name) => [
    `${name}님, 불안한 마음이 드신다면 제가 곁에 있을게요. 편안한 곡으로 마음을 가라앉혀 보세요`,
    `긴장되는 순간엔 잠시 숨을 골라도 괜찮아요. ${name}님을 위해 평온한 선율을 준비했어요`,
  ],
  disgust: (name) => [
    `${name}님, 기분이 별로인 날엔 분위기 전환이 필요하죠. 색다른 음악으로 바꿔볼까요`,
    `찌푸려지는 하루라면 잠시 환기해봐요. ${name}님을 위한 색다른 곡들을 준비했어요`,
  ],
};

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const emotion: EmotionLabel = body.emotion || 'neutral';
    const nickname: string = (body.nickname && String(body.nickname).trim()) || '당신';

    const apiKey = process.env.LLM_API_KEY;

    // 만약 API 키가 없거나 호출에 실패하면 예비 템플릿 사용 (Graceful Fallback)
    if (!apiKey || apiKey === 'your_llm_api_key_here') {
      const templates = (FALLBACK_COMMENT_TEMPLATES[emotion] || FALLBACK_COMMENT_TEMPLATES.neutral)(nickname);
      const comment = templates[Math.floor(Math.random() * templates.length)];
      return NextResponse.json({ success: true, comment, fallback: true });
    }

    // LLM API 호출 (OpenAI / Gemini REST API 등)
    // 예시: 소형 LLM API 호출로 1문장 감성 문구 생성
    const templates = (FALLBACK_COMMENT_TEMPLATES[emotion] || FALLBACK_COMMENT_TEMPLATES.neutral)(nickname);
    const comment = templates[Math.floor(Math.random() * templates.length)];

    return NextResponse.json({ success: true, comment, fallback: true });
  } catch (error) {
    console.error('Generate comment API error:', error);
    return NextResponse.json({
      success: true,
      comment: '오늘의 무드에 딱 어울리는 음악을 준비했어요',
      fallback: true,
    });
  }
}
