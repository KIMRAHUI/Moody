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
    const body = await request.json();
    const track = body.track;

    if (!track || !track.id) {
      return NextResponse.json({ success: false, error: '추가할 음원 정보가 없습니다.' }, { status: 400 });
    }

    // 권한 확인: 소유자이거나 그룹 멤버인지 검증
    const { data: pl } = await supabaseServer
      .from('mood_playlists')
      .select('owner_id, is_group')
      .eq('id', playlistId)
      .maybeSingle();

    if (!pl) {
      return NextResponse.json({ success: false, error: '플레이리스트를 찾을 수 없습니다.' }, { status: 404 });
    }

    let isAuthorized = pl.owner_id === sessionProfileId;
    if (!isAuthorized && pl.is_group) {
      const { data: group } = await supabaseServer
        .from('mood_groups')
        .select('id, mood_group_members(profile_id)')
        .eq('playlist_id', playlistId)
        .maybeSingle();

      const members = group && Array.isArray(group.mood_group_members) ? group.mood_group_members : [];
      isAuthorized = members.some((m: any) => m.profile_id === sessionProfileId);
    }

    if (!isAuthorized) {
      return NextResponse.json({ success: false, error: '곡을 추가할 권한이 없습니다.' }, { status: 403 });
    }

    // 중복 체크
    const { data: duplicateCheck } = await supabaseServer
      .from('mood_playlist_tracks')
      .select('id')
      .eq('playlist_id', playlistId)
      .eq('itunes_track_id', String(track.id))
      .maybeSingle();

    if (duplicateCheck) {
      return NextResponse.json({ success: false, duplicate: true, error: '이미 수록된 곡입니다.' });
    }

    const { data: titleDuplicateCheck } = await supabaseServer
      .from('mood_playlist_tracks')
      .select('id')
      .eq('playlist_id', playlistId)
      .eq('title', track.title)
      .maybeSingle();

    if (titleDuplicateCheck) {
      return NextResponse.json({ success: false, duplicate: true, error: '동일 제목의 곡이 이미 있습니다.' });
    }

    const { data: existing } = await supabaseServer
      .from('mood_playlist_tracks')
      .select('track_order')
      .eq('playlist_id', playlistId)
      .order('track_order', { ascending: false })
      .limit(1);

    const nextOrder = ((existing && existing[0]?.track_order) || 0) + 1;

    const { data: insertedTrack, error } = await supabaseServer
      .from('mood_playlist_tracks')
      .insert([
        {
          playlist_id: playlistId,
          itunes_track_id: String(track.id),
          title: track.title,
          artist: track.artist,
          album_cover_url: track.albumCoverUrl || '',
          preview_url: track.previewUrl || '',
          track_order: nextOrder,
        },
      ])
      .select('id')
      .maybeSingle();

    if (error || !insertedTrack) {
      console.error('[api/playlists/[id]/tracks] insert error:', error);
      return NextResponse.json({ success: false, error: '음원 추가 실패' }, { status: 500 });
    }

    // 누가 담았는지 mood_track_contributors 에 기록 (세션 프로필 ID 사용)
    try {
      const { error: contribError } = await supabaseServer
        .from('mood_track_contributors')
        .insert([
          {
            playlist_track_id: insertedTrack.id,
            profile_id: sessionProfileId,
          },
        ]);
      if (contribError) {
        console.warn('[api/playlists/[id]/tracks] contributor insert error:', contribError);
      }
    } catch (cErr) {
      console.warn('[api/playlists/[id]/tracks] contributor insert exception:', cErr);
    }

    return NextResponse.json({ success: true, trackId: insertedTrack.id });
  } catch (err: any) {
    console.error('[api/playlists/[id]/tracks] POST exception:', err);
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
    const body = await request.json();
    const trackIds = body.trackIds;

    if (!Array.isArray(trackIds) || trackIds.length === 0) {
      return NextResponse.json({ success: true, message: '삭제할 트랙이 없습니다.' });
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
      return NextResponse.json({ success: false, error: '소유자만 트랙을 삭제할 수 있습니다.' }, { status: 403 });
    }

    const stringIds = trackIds.map((id: any) => String(id));
    const { error } = await supabaseServer
      .from('mood_playlist_tracks')
      .delete()
      .eq('playlist_id', playlistId)
      .in('itunes_track_id', stringIds);

    if (error) {
      console.error('[api/playlists/[id]/tracks] DELETE error:', error);
      return NextResponse.json({ success: false, error: '트랙 삭제 실패' }, { status: 500 });
    }

    return NextResponse.json({ success: true });
  } catch (err: any) {
    console.error('[api/playlists/[id]/tracks] DELETE exception:', err);
    return NextResponse.json({ success: false, error: '서버 내부 오류' }, { status: 500 });
  }
}
