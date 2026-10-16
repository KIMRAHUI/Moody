import { NextResponse } from 'next/server';
import { supabaseServer } from '@/lib/supabase/server';
import { verifyAdminSession } from '@/lib/auth/session';

export async function POST() {
  if (!verifyAdminSession()) {
    return NextResponse.json({ success: false, error: '관리자 인증이 유효하지 않습니다.' }, { status: 401 });
  }

  try {
    // 좋아요 전체 삭제
    await supabaseServer
      .from('mood_playlist_likes')
      .delete()
      .neq('id', '00000000-0000-0000-0000-000000000000');

    // 플레이리스트 like_count 0으로 초기화
    await supabaseServer
      .from('mood_playlists')
      .update({ like_count: 0 })
      .neq('id', '00000000-0000-0000-0000-000000000000');

    return NextResponse.json({ success: true, message: '모든 좋아요가 초기화되었습니다.' });
  } catch (err: any) {
    console.error('[api/admin/reset-likes] exception:', err);
    return NextResponse.json({ success: false, error: '서버 내부 오류' }, { status: 500 });
  }
}
