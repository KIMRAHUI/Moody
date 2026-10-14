import { NextRequest, NextResponse } from 'next/server';
import { supabaseServer } from '@/lib/supabase/server';
import { getSessionProfileId } from '@/lib/auth/session';

export async function POST(request: NextRequest) {
  try {
    const sessionProfileId = getSessionProfileId();
    if (!sessionProfileId) {
      return NextResponse.json({ success: false, error: '로그인이 필요합니다.' }, { status: 401 });
    }

    const { playlistIds } = await request.json();
    if (!Array.isArray(playlistIds) || playlistIds.length === 0) {
      return NextResponse.json({ success: true, message: '삭제할 대상이 없습니다.' });
    }

    // 1. 내 보관함 스크랩 매핑 삭제 (세션 유저 소유만)
    await supabaseServer
      .from('mood_user_saved_playlists')
      .delete()
      .eq('profile_id', sessionProfileId)
      .in('playlist_id', playlistIds);

    // 2. 내가 소유한 플레이리스트만 삭제 (소유자 불일치 삭제 방지)
    const { error } = await supabaseServer
      .from('mood_playlists')
      .delete()
      .eq('owner_id', sessionProfileId)
      .in('id', playlistIds);

    if (error) {
      console.error('[api/playlists/batch-delete] delete error:', error);
      return NextResponse.json({ success: false, error: '삭제 처리 중 오류가 발생했습니다.' }, { status: 500 });
    }

    return NextResponse.json({ success: true });
  } catch (err: any) {
    console.error('[api/playlists/batch-delete] exception:', err);
    return NextResponse.json({ success: false, error: '서버 내부 오류' }, { status: 500 });
  }
}
