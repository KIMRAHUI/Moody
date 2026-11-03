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
    const {
      title,
      category = '일반',
      moodTag = 'neutral',
      isPublic = true,
      isGroup = false,
      tracks = [],
    } = body;

    const cleanTitle = (title || '').trim();
    if (!cleanTitle) {
      return NextResponse.json({ success: false, error: '플레이리스트 제목을 입력해 주세요.' }, { status: 400 });
    }

    // 1. 플레이리스트 생성 (owner_id는 세션의 profile_id로 강제)
    const { data: newPlaylist, error: plErr } = await supabaseServer
      .from('mood_playlists')
      .insert([
        {
          owner_id: sessionProfileId,
          title: cleanTitle,
          category,
          mood_tag: moodTag,
          is_public: isPublic,
          is_group: isGroup,
        },
      ])
      .select()
      .single();

    if (plErr || !newPlaylist) {
      console.error('[api/playlists] insert playlist error:', plErr);
      return NextResponse.json({ success: false, error: '플레이리스트 생성 실패' }, { status: 500 });
    }

    // 2. 수록곡 등록
    if (Array.isArray(tracks) && tracks.length > 0) {
      const trackPayloads = tracks.map((t: any, idx: number) => ({
        playlist_id: newPlaylist.id,
        itunes_track_id: String(t.id),
        title: t.title,
        artist: t.artist,
        album_cover_url: t.albumCoverUrl || '',
        preview_url: t.previewUrl || '',
        track_order: idx + 1,
      }));

      const { data: insertedTracks, error: trackErr } = await supabaseServer
        .from('mood_playlist_tracks')
        .insert(trackPayloads)
        .select('id');

      if (trackErr) {
        console.error('[api/playlists] insert tracks error:', trackErr);
      } else if (insertedTracks && insertedTracks.length > 0) {
        try {
          const contribPayloads = insertedTracks.map((t: { id: string }) => ({
            playlist_track_id: t.id,
            profile_id: sessionProfileId,
          }));
          const { error: contribErr } = await supabaseServer
            .from('mood_track_contributors')
            .insert(contribPayloads);
          if (contribErr) {
            console.warn('[api/playlists] insert track contributors error:', contribErr);
          }
        } catch (cErr) {
          console.warn('[api/playlists] insert track contributors exception:', cErr);
        }
      }
    }

    // 3. 내 보관함에 등록
    const sectionType = isGroup ? 'group_room' : 'my_created';
    await supabaseServer.from('mood_user_saved_playlists').insert([
      {
        profile_id: sessionProfileId,
        playlist_id: newPlaylist.id,
        section_type: sectionType,
      },
    ]);

    // 4. 그룹 룸인 경우 그룹 및 멤버 등록
    let inviteCode: string | undefined = undefined;
    if (isGroup) {
      inviteCode = Math.random().toString(36).substring(2, 8).toUpperCase();
      const { data: newGroup } = await supabaseServer
        .from('mood_groups')
        .insert([
          {
            playlist_id: newPlaylist.id,
            invite_code: inviteCode,
            created_by: sessionProfileId,
          },
        ])
        .select()
        .single();

      if (newGroup) {
        await supabaseServer.from('mood_group_members').insert([
          {
            group_id: newGroup.id,
            profile_id: sessionProfileId,
          },
        ]);
      }
    }

    return NextResponse.json({
      success: true,
      playlist: {
        id: newPlaylist.id,
        ownerId: newPlaylist.owner_id,
        title: newPlaylist.title,
        moodTag: newPlaylist.mood_tag,
        category: newPlaylist.category,
        isPublic: newPlaylist.is_public,
        isGroup: newPlaylist.is_group,
        inviteCode,
        sectionType,
        likeCount: 0,
        savedCount: 0,
        tracks,
      },
    });
  } catch (err: any) {
    console.error('[api/playlists] exception:', err);
    return NextResponse.json({ success: false, error: '서버 내부 오류' }, { status: 500 });
  }
}
