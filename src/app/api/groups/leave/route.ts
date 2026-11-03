import { NextRequest, NextResponse } from 'next/server';
import { supabaseServer } from '@/lib/supabase/server';
import { getSessionProfileId } from '@/lib/auth/session';

export async function POST(request: NextRequest) {
  try {
    const sessionProfileId = getSessionProfileId();
    if (!sessionProfileId) {
      return NextResponse.json({ success: false, error: '로그인이 필요합니다.' }, { status: 401 });
    }

    const { playlistId, deleteMyTracks } = await request.json();
    if (!playlistId) {
      return NextResponse.json({ success: false, error: '플레이리스트 ID가 필요합니다.' }, { status: 400 });
    }

    const { data: group } = await supabaseServer
      .from('mood_groups')
      .select('id, created_by')
      .eq('playlist_id', playlistId)
      .maybeSingle();

    if (group) {
      await supabaseServer
        .from('mood_group_members')
        .delete()
        .eq('group_id', group.id)
        .eq('profile_id', sessionProfileId);
    }

    // 보관함 매핑 삭제
    await supabaseServer
      .from('mood_user_saved_playlists')
      .delete()
      .eq('playlist_id', playlistId)
      .eq('profile_id', sessionProfileId);

    // 내 수록곡 삭제 옵션 (해당 방의 내 곡만 한정 삭제)
    if (deleteMyTracks) {
      try {
        // 1. 해당 방(playlistId)에 속한 트랙 목록만 조회
        const { data: roomTracks, error: roomTracksErr } = await supabaseServer
          .from('mood_playlist_tracks')
          .select('id')
          .eq('playlist_id', playlistId);

        if (roomTracksErr) {
          console.warn('[api/groups/leave] fetch room tracks error:', roomTracksErr);
        }

        if (roomTracks && roomTracks.length > 0) {
          const roomTrackIds = roomTracks.map((t: any) => t.id);

          // 2. 해당 방의 트랙 중 내가 담은 곡(contributors)만 한정 조회
          const { data: myContribs, error: myContribsErr } = await supabaseServer
            .from('mood_track_contributors')
            .select('id, playlist_track_id')
            .eq('profile_id', sessionProfileId)
            .in('playlist_track_id', roomTrackIds);

          if (myContribsErr) {
            console.warn('[api/groups/leave] fetch my contribs error:', myContribsErr);
          }

          if (myContribs && myContribs.length > 0) {
            const myTrackIds = myContribs.map((c: any) => c.playlist_track_id);
            const myContribIds = myContribs.map((c: any) => c.id);

            // 3. 해당 트랙들의 contributors 레코드 정리
            const { error: delContribErr } = await supabaseServer
              .from('mood_track_contributors')
              .delete()
              .in('id', myContribIds);

            if (delContribErr) {
              console.warn('[api/groups/leave] delete contributors error:', delContribErr);
            }

            // 4. 해당 방의 내 트랙만 mood_playlist_tracks 에서 삭제 (다른 방 곡 절대 보호)
            const { error: delTracksErr } = await supabaseServer
              .from('mood_playlist_tracks')
              .delete()
              .eq('playlist_id', playlistId)
              .in('id', myTrackIds);

            if (delTracksErr) {
              console.warn('[api/groups/leave] delete room tracks error:', delTracksErr);
            }
          }
        }
      } catch (err) {
        console.warn('[api/groups/leave] track cleanup exception:', err);
      }
    }

    // 그룹 잔여 멤버 처리 및 방장 위임
    if (group) {
      const { data: remainingMembers } = await supabaseServer
        .from('mood_group_members')
        .select('profile_id')
        .eq('group_id', group.id)
        .order('joined_at', { ascending: true });

      if (!remainingMembers || remainingMembers.length === 0) {
        await supabaseServer.from('mood_playlists').delete().eq('id', playlistId);
      } else if (group.created_by === sessionProfileId) {
        const nextHostId = remainingMembers[0].profile_id;
        await supabaseServer
          .from('mood_groups')
          .update({ created_by: nextHostId })
          .eq('id', group.id);

        await supabaseServer
          .from('mood_playlists')
          .update({ owner_id: nextHostId })
          .eq('id', playlistId);

        try {
          await supabaseServer.rpc('transfer_group_host_on_leave', {
            p_group_id: group.id,
            p_leaving_user_id: sessionProfileId,
          });
        } catch (rpcErr) {}
      }
    }

    return NextResponse.json({ success: true });
  } catch (err: any) {
    console.error('[api/groups/leave] exception:', err);
    return NextResponse.json({ success: false, error: '서버 내부 오류' }, { status: 500 });
  }
}
