import { NextRequest, NextResponse } from 'next/server';
import { supabaseServer } from '@/lib/supabase/server';
import { getSessionProfileId } from '@/lib/auth/session';

interface Params {
  params: { id: string };
}

export async function PATCH(request: NextRequest, { params }: Params) {
  try {
    const sessionProfileId = getSessionProfileId();
    if (!sessionProfileId) {
      return NextResponse.json({ success: false, error: '로그인이 필요합니다.' }, { status: 401 });
    }

    const playlistId = params.id;
    if (!playlistId) {
      return NextResponse.json({ success: false, error: '플레이리스트 ID가 필요합니다.' }, { status: 400 });
    }

    // 소유자 검증
    const { data: pl } = await supabaseServer
      .from('mood_playlists')
      .select('owner_id')
      .eq('id', playlistId)
      .maybeSingle();

    if (!pl) {
      return NextResponse.json({ success: false, error: '플레이리스트를 찾을 수 없습니다.' }, { status: 404 });
    }

    if (pl.owner_id !== sessionProfileId) {
      return NextResponse.json({ success: false, error: '본인이 소유한 플레이리스트만 수정할 수 있습니다.' }, { status: 403 });
    }

    const body = await request.json();
    const updatePayload: any = {};

    if (typeof body.title === 'string') {
      updatePayload.title = body.title.trim();
      updatePayload.title_status = 'COMPLETED';
      updatePayload.warning_sent_at = null;
    }

    if (typeof body.isPublic === 'boolean') {
      updatePayload.is_public = body.isPublic;
    }

    const { error } = await supabaseServer
      .from('mood_playlists')
      .update(updatePayload)
      .eq('id', playlistId);

    if (error) {
      console.error('[api/playlists/[id]] update error:', error);
      return NextResponse.json({ success: false, error: '플레이리스트 수정 실패' }, { status: 500 });
    }

    return NextResponse.json({ success: true });
  } catch (err: any) {
    console.error('[api/playlists/[id]] exception:', err);
    return NextResponse.json({ success: false, error: '서버 내부 오류' }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest, { params }: Params) {
  try {
    const sessionProfileId = getSessionProfileId();
    if (!sessionProfileId) {
      return NextResponse.json({ success: false, error: '로그인이 필요합니다.' }, { status: 401 });
    }

    const playlistId = params.id;

    // 소유자 확인
    const { data: pl } = await supabaseServer
      .from('mood_playlists')
      .select('owner_id')
      .eq('id', playlistId)
      .maybeSingle();

    if (!pl) {
      return NextResponse.json({ success: false, error: '대상을 찾을 수 없습니다.' }, { status: 404 });
    }

    if (pl.owner_id !== sessionProfileId) {
      return NextResponse.json({ success: false, error: '본인 플레이리스트만 삭제할 수 있습니다.' }, { status: 403 });
    }

    await supabaseServer
      .from('mood_user_saved_playlists')
      .delete()
      .eq('playlist_id', playlistId);

    const { error } = await supabaseServer
      .from('mood_playlists')
      .delete()
      .eq('id', playlistId);

    if (error) {
      return NextResponse.json({ success: false, error: '삭제 실패' }, { status: 500 });
    }

    return NextResponse.json({ success: true });
  } catch (err: any) {
    console.error('[api/playlists/[id]] delete exception:', err);
    return NextResponse.json({ success: false, error: '서버 내부 오류' }, { status: 500 });
  }
}
