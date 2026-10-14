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

    // 내 수록곡 삭제 옵션
    if (deleteMyTracks) {
      try {
        const { data: contribs } = await supabaseServer
          .from('mood_track_contributors')
          .select('playlist_track_id')
          .eq('profile_id', sessionProfileId);

        if (contribs && contribs.length > 0) {
          const trackIds = contribs.map((c: any) => c.playlist_track_id);
          await supabaseServer
            .from('mood_playlist_tracks')
            .delete()
            .in('id', trackIds);

          await supabaseServer
            .from('mood_track_contributors')
            .delete()
            .eq('profile_id', sessionProfileId);
        }
      } catch (err) {
        console.warn('[api/groups/leave] track contributors cleanup skipped:', err);
      }

      try {
        await supabaseServer
          .from('mood_playlist_tracks')
          .delete()
          .eq('playlist_id', playlistId)
          .eq('added_by', sessionProfileId);
      } catch (err) {
        console.warn('[api/groups/leave] added_by cleanup skipped:', err);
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
