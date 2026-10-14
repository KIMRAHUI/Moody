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
    const body = await request.json().catch(() => ({}));
    const sectionType = body.sectionType || 'scraped';

    // 중복 저장 방지
    const { data: existing } = await supabaseServer
      .from('mood_user_saved_playlists')
      .select('id')
      .eq('profile_id', sessionProfileId)
      .eq('playlist_id', playlistId)
      .maybeSingle();

    if (!existing) {
      const { error } = await supabaseServer.from('mood_user_saved_playlists').insert([
        {
          profile_id: sessionProfileId,
          playlist_id: playlistId,
          section_type: sectionType,
        },
      ]);

      if (error) {
        console.error('[api/playlists/[id]/save] insert error:', error);
        return NextResponse.json({ success: false, error: '보관함 저장 실패' }, { status: 500 });
      }
    }

    // saved_count 집계 및 업데이트
    const { count } = await supabaseServer
      .from('mood_user_saved_playlists')
      .select('id', { count: 'exact', head: true })
      .eq('playlist_id', playlistId);

    await supabaseServer
      .from('mood_playlists')
      .update({ saved_count: count || 0 })
      .eq('id', playlistId);

    return NextResponse.json({ success: true, savedCount: count || 0 });
  } catch (err: any) {
    console.error('[api/playlists/[id]/save] exception:', err);
    return NextResponse.json({ success: false, error: '서버 내부 오류' }, { status: 500 });
  }
}
