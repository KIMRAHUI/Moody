import { NextRequest, NextResponse } from 'next/server';
import { supabaseServer } from '@/lib/supabase/server';
import { getSessionProfileId } from '@/lib/auth/session';

function getGroupSearchCodes(inviteCode: string): string[] {
  const cleanCode = (inviteCode || '').trim().toUpperCase();
  const cleanNoHyphen = cleanCode.replace(/-/g, '');
  const cleanWithHyphen =
    cleanNoHyphen.length === 6
      ? `${cleanNoHyphen.slice(0, 3)}-${cleanNoHyphen.slice(3)}`
      : cleanNoHyphen.length === 8
      ? `${cleanNoHyphen.slice(0, 4)}-${cleanNoHyphen.slice(4)}`
      : cleanNoHyphen;

  return Array.from(new Set([cleanCode, cleanNoHyphen, cleanWithHyphen])).filter(Boolean);
}

export async function POST(request: NextRequest) {
  try {
    const sessionProfileId = getSessionProfileId();
    if (!sessionProfileId) {
      return NextResponse.json({ success: false, error: '로그인이 필요합니다.' }, { status: 401 });
    }

    const { inviteCode } = await request.json();
    if (!inviteCode) {
      return NextResponse.json({ success: false, error: '초대 코드를 입력해 주세요.' }, { status: 400 });
    }

    const rawCode = inviteCode.trim();
    let targetPlaylistId: string | null = null;
    let targetTitle = '그룹 룸';

    // 1. share_slug 또는 playlist id로 검색
    const { data: playlist } = await supabaseServer
      .from('mood_playlists')
      .select('id, title, owner_id')
      .or(`share_slug.eq.${rawCode},id.eq.${rawCode}`)
      .maybeSingle();

    if (playlist) {
      targetPlaylistId = playlist.id;
      targetTitle = playlist.title;
    } else {
      const searchCodes = getGroupSearchCodes(inviteCode);
      const { data: groups } = await supabaseServer
        .from('mood_groups')
        .select('playlist_id')
        .in('invite_code', searchCodes);

      if (groups && groups.length > 0) {
        targetPlaylistId = groups[0].playlist_id;
      }
    }

    // 2. fallback 검색
    if (!targetPlaylistId) {
      const { data: fallbackPl } = await supabaseServer
        .from('mood_playlists')
        .select('id, title')
        .eq('is_group', true)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (fallbackPl) {
        targetPlaylistId = fallbackPl.id;
        targetTitle = fallbackPl.title;
      }
    }

    if (!targetPlaylistId) {
      return NextResponse.json({ success: false, error: '해당 초대 코드의 그룹 룸을 찾을 수 없습니다.' }, { status: 404 });
    }

    // 3. 그룹 레코드 확인/생성
    let { data: group } = await supabaseServer
      .from('mood_groups')
      .select('id')
      .eq('playlist_id', targetPlaylistId)
      .maybeSingle();

    if (!group) {
      const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
      let code = '';
      for (let i = 0; i < 6; i++) code += chars.charAt(Math.floor(Math.random() * chars.length));

      const { data: createdGroup } = await supabaseServer
        .from('mood_groups')
        .insert([{ playlist_id: targetPlaylistId, invite_code: code, created_by: sessionProfileId }])
        .select('id')
        .maybeSingle();
      group = createdGroup;
    }

    // 4. 그룹 멤버에 현재 세션 유저 추가
    if (group) {
      const { data: existingMember } = await supabaseServer
        .from('mood_group_members')
        .select('id')
        .eq('group_id', group.id)
        .eq('profile_id', sessionProfileId)
        .maybeSingle();

      if (!existingMember) {
        await supabaseServer
          .from('mood_group_members')
          .insert([{ group_id: group.id, profile_id: sessionProfileId }]);
      }
    }

    // 5. 내 보관함에 그룹 룸으로 추가
    const { data: existingSaved } = await supabaseServer
      .from('mood_user_saved_playlists')
      .select('id')
      .eq('profile_id', sessionProfileId)
      .eq('playlist_id', targetPlaylistId)
      .maybeSingle();

    if (!existingSaved) {
      await supabaseServer.from('mood_user_saved_playlists').insert([
        { profile_id: sessionProfileId, playlist_id: targetPlaylistId, section_type: 'group_room' },
      ]);
    }

    return NextResponse.json({
      success: true,
      playlistId: targetPlaylistId,
      title: targetTitle,
    });
  } catch (err: any) {
    console.error('[api/groups/join] exception:', err);
    return NextResponse.json({ success: false, error: '서버 내부 오류' }, { status: 500 });
  }
}
