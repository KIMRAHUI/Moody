import { NextRequest, NextResponse } from 'next/server';
import { supabaseServer } from '@/lib/supabase/server';
import { getSessionProfileId } from '@/lib/auth/session';

// 초대 코드/링크에 허용하는 문자. PostgREST 필터 문법(쉼표, 괄호 등)이 섞여 들어오지 않도록 제한한다.
const CODE_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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

/**
 * DB 트리거에 의한 정원 초과 오류인지 판별한다.
 * - PostgreSQL 사용자 정의 예외 코드: P0001 (raise_exception)
 * - 트리거 예외 메시지: 'Group member limit reached (Max 3 members).'
 */
function isGroupFullError(error: any): boolean {
  if (!error) return false;
  const code = String(error.code || '').toUpperCase();
  const msg = String(error.message || '');
  return code === 'P0001' && msg.includes('Group member limit reached');
}

type PlaylistRow = { id: string; title: string; owner_id: string | null };

/**
 * 초대 코드로 대상 플레이리스트를 찾는다.
 * 순서: 플레이리스트 ID(UUID) → share_slug → mood_groups.invite_code.
 * 어느 것도 맞지 않으면 null. (예전에는 못 찾으면 "가장 최근에 만들어진 아무 그룹"으로 참여시켰는데,
 * 틀린 코드로 남의 그룹에 들어가는 문제가 있어 제거했다.)
 */
async function resolvePlaylist(code: string): Promise<PlaylistRow | null> {
  if (UUID_PATTERN.test(code)) {
    const { data } = await supabaseServer
      .from('mood_playlists')
      .select('id, title, owner_id')
      .eq('id', code)
      .maybeSingle();
    if (data) return data as PlaylistRow;
  }

  const { data: bySlug } = await supabaseServer
    .from('mood_playlists')
    .select('id, title, owner_id')
    .eq('share_slug', code)
    .maybeSingle();
  if (bySlug) return bySlug as PlaylistRow;

  const { data: groups } = await supabaseServer
    .from('mood_groups')
    .select('playlist_id')
    .in('invite_code', getGroupSearchCodes(code))
    .limit(1);

  const playlistId = groups?.[0]?.playlist_id;
  if (!playlistId) return null;

  const { data: byGroup } = await supabaseServer
    .from('mood_playlists')
    .select('id, title, owner_id')
    .eq('id', playlistId)
    .maybeSingle();
  return (byGroup as PlaylistRow) || null;
}

export async function POST(request: NextRequest) {
  try {
    const sessionProfileId = getSessionProfileId();
    if (!sessionProfileId) {
      return NextResponse.json(
        { success: false, code: 'unauthorized', error: '로그인이 필요합니다.' },
        { status: 401 }
      );
    }

    const { inviteCode } = await request.json();
    const rawCode = typeof inviteCode === 'string' ? inviteCode.trim() : '';
    if (!rawCode || !CODE_PATTERN.test(rawCode)) {
      return NextResponse.json(
        { success: false, code: 'not_found', error: '유효하지 않은 초대 코드입니다.' },
        { status: 404 }
      );
    }

    // 1. 대상 플레이리스트 찾기
    const playlist = await resolvePlaylist(rawCode);
    if (!playlist) {
      return NextResponse.json(
        { success: false, code: 'not_found', error: '해당 초대 코드의 그룹 룸을 찾을 수 없습니다.' },
        { status: 404 }
      );
    }
    const targetPlaylistId = playlist.id;
    const targetTitle = playlist.title || '그룹 룸';

    // 2. 그룹 레코드 조회
    let { data: group } = await supabaseServer
      .from('mood_groups')
      .select('id, created_by')
      .eq('playlist_id', targetPlaylistId)
      .maybeSingle();

    // 3. 방장 본인은 자기 초대 링크로 참여할 수 없다.
    //    방장이 넘겨받은 경우(leave 시 위임)도 있으므로 owner_id와 created_by를 모두 본다.
    if (playlist.owner_id === sessionProfileId || group?.created_by === sessionProfileId) {
      return NextResponse.json(
        {
          success: false,
          code: 'own_group',
          error: '내가 만든 그룹 룸이에요.',
          playlistId: targetPlaylistId,
          title: targetTitle,
        },
        { status: 409 }
      );
    }

    // 4. 이미 멤버면 아무것도 추가하지 않는다.
    if (group) {
      const { data: existingMember } = await supabaseServer
        .from('mood_group_members')
        .select('id')
        .eq('group_id', group.id)
        .eq('profile_id', sessionProfileId)
        .maybeSingle();

      if (existingMember) {
        return NextResponse.json(
          {
            success: false,
            code: 'already_member',
            error: '이미 참여 중인 그룹 룸이에요.',
            playlistId: targetPlaylistId,
            title: targetTitle,
          },
          { status: 409 }
        );
      }
    }

    // 5. 그룹 레코드가 없으면 생성. 방장은 참여자가 아니라 플레이리스트 소유자로 둔다.
    if (!group) {
      const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
      let code = '';
      for (let i = 0; i < 6; i++) code += chars.charAt(Math.floor(Math.random() * chars.length));

      const { data: createdGroup } = await supabaseServer
        .from('mood_groups')
        .insert([{ playlist_id: targetPlaylistId, invite_code: code, created_by: playlist.owner_id }])
        .select('id, created_by')
        .maybeSingle();
      group = createdGroup;
    }

    if (!group) {
      return NextResponse.json(
        { success: false, code: 'error', error: '그룹을 생성하거나 찾을 수 없습니다.' },
        { status: 500 }
      );
    }

    // 6. 그룹 멤버에 현재 세션 유저 추가 (인원 제한 DB 트리거 검증)
    const { error: insertMemberError } = await supabaseServer
      .from('mood_group_members')
      .insert([{ group_id: group.id, profile_id: sessionProfileId }]);

    if (insertMemberError) {
      console.warn('[api/groups/join] member insert error:', insertMemberError);

      if (isGroupFullError(insertMemberError)) {
        return NextResponse.json(
          {
            success: false,
            code: 'group_full',
            error: '그룹 룸 인원이 가득 찼어요.',
            playlistId: targetPlaylistId,
            title: targetTitle,
          },
          { status: 409 }
        );
      }

      return NextResponse.json(
        {
          success: false,
          code: 'error',
          error: '그룹 참여 처리 중 오류가 발생했습니다.',
        },
        { status: 500 }
      );
    }

    // 7. 내 보관함에 그룹 룸으로 추가 (멤버 추가가 성공한 경우에만 실행)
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
    return NextResponse.json({ success: false, code: 'error', error: '서버 내부 오류' }, { status: 500 });
  }
}
