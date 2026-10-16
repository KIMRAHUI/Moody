import { NextRequest, NextResponse } from 'next/server';
import { supabaseServer } from '@/lib/supabase/server';
import { getSessionProfileId } from '@/lib/auth/session';

interface Params {
  params: { id: string };
}

export async function POST(request: NextRequest, { params }: Params) {
  try {
    const sessionProfileId = getSessionProfileId();
    if (!sessionProfileId) {
      return NextResponse.json({ success: false, error: '로그인이 필요합니다.' }, { status: 401 });
    }

    const playlistId = params.id;
    if (!playlistId) {
      return NextResponse.json({ success: false, error: '플레이리스트 ID가 필요합니다.' }, { status: 400 });
    }

    // 1. 기존 좋아요 여부 확인
    const { data: existingLike } = await supabaseServer
      .from('mood_playlist_likes')
      .select('id')
      .eq('profile_id', sessionProfileId)
      .eq('playlist_id', playlistId)
      .maybeSingle();

    let isLiked = false;
    if (existingLike) {
      await supabaseServer.from('mood_playlist_likes').delete().eq('id', existingLike.id);
      isLiked = false;
    } else {
      await supabaseServer
        .from('mood_playlist_likes')
        .insert([{ profile_id: sessionProfileId, playlist_id: playlistId }]);
      isLiked = true;
    }

    // 2. 정확한 좋아요 카운트 계산 및 플레이리스트 반영
    const { count } = await supabaseServer
      .from('mood_playlist_likes')
      .select('id', { count: 'exact', head: true })
      .eq('playlist_id', playlistId);

    await supabaseServer
      .from('mood_playlists')
      .update({ like_count: count || 0 })
      .eq('id', playlistId);

    return NextResponse.json({ success: true, isLiked, likeCount: count || 0 });
  } catch (err: any) {
    console.error('[api/playlists/[id]/like] exception:', err);
    return NextResponse.json({ success: false, error: '서버 내부 오류' }, { status: 500 });
  }
}
