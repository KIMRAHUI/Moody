import { NextResponse } from 'next/server';
import { supabaseServer } from '@/lib/supabase/server';
import { verifyAdminSession } from '@/lib/auth/session';

export async function GET() {
  if (!verifyAdminSession()) {
    return NextResponse.json({ success: false, error: '관리자 인증이 유효하지 않습니다.' }, { status: 401 });
  }

  try {
    const { data, error } = await supabaseServer
      .from('mood_profiles')
      .select('id, nickname, avatar_url, auth_provider, music_keywords, nickname_status, nickname_requested_at, created_at')
      .order('created_at', { ascending: false });

    if (error) {
      console.error('[api/admin/users] fetch error:', error);
      return NextResponse.json({ success: false, error: '유저 목록 조회 실패' }, { status: 500 });
    }

    return NextResponse.json({ success: true, users: data || [] });
  } catch (err: any) {
    console.error('[api/admin/users] exception:', err);
    return NextResponse.json({ success: false, error: '서버 내부 오류' }, { status: 500 });
  }
}
