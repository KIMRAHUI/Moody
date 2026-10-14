import { NextRequest, NextResponse } from 'next/server';
import { supabaseServer } from '@/lib/supabase/server';
import { getSessionProfileId } from '@/lib/auth/session';

export async function POST(request: NextRequest) {
  try {
    const sessionProfileId = getSessionProfileId();
    if (!sessionProfileId) {
      return NextResponse.json({ success: false, error: '로그인이 필요합니다.' }, { status: 401 });
    }

    const body = await request.json();
    const { nickname, avatar_url, auth_provider, music_keywords } = body;
    const cleanNickname = (nickname || '').trim();

    if (!cleanNickname) {
      return NextResponse.json({ success: false, error: '닉네임을 입력해 주세요.' }, { status: 400 });
    }

    const keywords = Array.isArray(music_keywords) ? music_keywords : [];

    // 기존 프로필 조회
    const { data: existing } = await supabaseServer
      .from('mood_profiles')
      .select('id')
      .eq('id', sessionProfileId)
      .maybeSingle();

    if (existing) {
      const updatePayload: any = {
        nickname: cleanNickname,
        music_keywords: keywords,
        nickname_status: 'COMPLETED',
      };
      if (avatar_url) updatePayload.avatar_url = avatar_url;
      if (auth_provider) updatePayload.auth_provider = auth_provider;

      const { data, error } = await supabaseServer
        .from('mood_profiles')
        .update(updatePayload)
        .eq('id', sessionProfileId)
        .select('id, nickname, avatar_url, auth_provider, music_keywords, nickname_status, nickname_requested_at')
        .single();

      if (error) {
        console.error('[api/users/profile] update error:', error);
        return NextResponse.json({ success: false, error: '프로필 업데이트 실패' }, { status: 500 });
      }

      return NextResponse.json({ success: true, profile: data });
    }

    // 신규 생성 (기존에 세션은 발급되었으나 DB 행이 없는 경우)
    const insertPayload = {
      id: sessionProfileId,
      nickname: cleanNickname,
      avatar_url: avatar_url || `https://api.dicebear.com/7.x/bottts/svg?seed=${encodeURIComponent(cleanNickname)}`,
      auth_provider: auth_provider || 'naver',
      music_keywords: keywords,
      nickname_status: 'COMPLETED',
    };

    const { data, error } = await supabaseServer
      .from('mood_profiles')
      .insert([insertPayload])
      .select('id, nickname, avatar_url, auth_provider, music_keywords, nickname_status, nickname_requested_at')
      .single();

    if (error) {
      console.error('[api/users/profile] insert error:', error);
      return NextResponse.json({ success: false, error: '프로필 생성 실패' }, { status: 500 });
    }

    return NextResponse.json({ success: true, profile: data });
  } catch (err: any) {
    console.error('[api/users/profile] exception:', err);
    return NextResponse.json({ success: false, error: '서버 내부 오류' }, { status: 500 });
  }
}
