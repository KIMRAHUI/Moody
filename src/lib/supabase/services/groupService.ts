import { supabase } from '../client';

/**
 * 그룹 초대 코드 규격화 헬퍼
 */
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
 * 그룹 플레이리스트 초대 코드 생성/조회 (서버 API 호출)
 */
export async function getOrCreateGroupInviteCode(
  playlistId: string,
  _ownerId?: string
): Promise<string | null> {
  try {
    const res = await fetch('/api/groups/invite-code', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ playlistId }),
    });
    const json = await res.json();
    if (!res.ok || !json.success) {
      console.error('getOrCreateGroupInviteCode API error:', json.error);
      return null;
    }
    return json.inviteCode || null;
  } catch (err) {
    console.error('getOrCreateGroupInviteCode network error:', err);
    return null;
  }
}

/**
 * 초대 코드로 그룹 정보 사전 조회 (브라우저 조회 전용)
 */
export async function fetchGroupByInviteCode(
  inviteCode: string
): Promise<{ playlistId: string; title: string; ownerNickname: string; trackCount: number; memberCount: number } | null> {
  if (!inviteCode) return null;
  const rawCode = inviteCode.trim();

  const { data: playlist } = await supabase
    .from('mood_playlists')
    .select('id, title, owner_id, share_slug')
    .or(`share_slug.eq.${rawCode},id.eq.${rawCode}`)
    .maybeSingle();

  if (playlist) {
    let ownerNickname = '방장';
    if (playlist.owner_id) {
      const { data: profile } = await supabase
        .from('mood_profiles')
        .select('nickname')
        .eq('id', playlist.owner_id)
        .maybeSingle();
      if (profile?.nickname) ownerNickname = profile.nickname;
    }

    let trackCount = 0;
    try {
      const { count } = await supabase
        .from('mood_playlist_tracks')
        .select('id', { count: 'exact', head: true })
        .eq('playlist_id', playlist.id);
      trackCount = count || 0;
    } catch (e) {}

    const { data: group } = await supabase
      .from('mood_groups')
      .select('id, mood_group_members(id)')
      .eq('playlist_id', playlist.id)
      .maybeSingle();

    const memberCount = group && Array.isArray(group.mood_group_members)
      ? group.mood_group_members.length
      : 1;

    return {
      playlistId: playlist.id,
      title: playlist.title,
      ownerNickname,
      trackCount,
      memberCount: Math.max(memberCount, 1),
    };
  }

  const searchCodes = getGroupSearchCodes(inviteCode);
  const { data: groups } = await supabase
    .from('mood_groups')
    .select('id, playlist_id, invite_code, mood_group_members(id)')
    .in('invite_code', searchCodes);

  if (groups && groups.length > 0) {
    const group = groups[0];
    const { data: pl } = await supabase
      .from('mood_playlists')
      .select('id, title, owner_id')
      .eq('id', group.playlist_id)
      .maybeSingle();

    let ownerNickname = '방장';
    if (pl?.owner_id) {
      const { data: profile } = await supabase
        .from('mood_profiles')
        .select('nickname')
        .eq('id', pl.owner_id)
        .maybeSingle();
      if (profile?.nickname) ownerNickname = profile.nickname;
    }

    let trackCount = 0;
    try {
      const { count } = await supabase
        .from('mood_playlist_tracks')
        .select('id', { count: 'exact', head: true })
        .eq('playlist_id', group.playlist_id);
      trackCount = count || 0;
    } catch (e) {}

    return {
      playlistId: group.playlist_id,
      title: pl?.title || '그룹 룸',
      ownerNickname,
      trackCount,
      memberCount: Math.max(Array.isArray(group.mood_group_members) ? group.mood_group_members.length : 1, 1),
    };
  }

  const { data: fallbackPl } = await supabase
    .from('mood_playlists')
    .select('id, title, owner_id')
    .eq('is_group', true)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (fallbackPl) {
    let ownerNickname = '방장';
    if (fallbackPl.owner_id) {
      const { data: profile } = await supabase
        .from('mood_profiles')
        .select('nickname')
        .eq('id', fallbackPl.owner_id)
        .maybeSingle();
      if (profile?.nickname) ownerNickname = profile.nickname;
    }

    let trackCount = 0;
    try {
      const { count } = await supabase
        .from('mood_playlist_tracks')
        .select('id', { count: 'exact', head: true })
        .eq('playlist_id', fallbackPl.id);
      trackCount = count || 0;
    } catch (e) {}

    return {
      playlistId: fallbackPl.id,
      title: fallbackPl.title,
      ownerNickname,
      trackCount,
      memberCount: 1,
    };
  }

  return null;
}

/**
 * 초대 코드로 그룹 룸에 참여 (서버 API 호출)
 */
export async function joinGroupByInviteCode(
  inviteCode: string,
  _profileId?: string
): Promise<{ playlistId: string; title: string } | null> {
  try {
    const res = await fetch('/api/groups/join', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ inviteCode }),
    });
    const json = await res.json();
    if (!res.ok || !json.success) {
      console.error('joinGroupByInviteCode API error:', json.error);
      return null;
    }
    return {
      playlistId: json.playlistId,
      title: json.title,
    };
  } catch (err) {
    console.error('joinGroupByInviteCode network error:', err);
    return null;
  }
}

/**
 * 그룹 룸 탈퇴 (서버 API 호출)
 */
export async function leaveGroup(
  playlistId: string,
  _profileId: string,
  deleteMyTracks: boolean
): Promise<boolean> {
  try {
    const res = await fetch('/api/groups/leave', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ playlistId, deleteMyTracks }),
    });
    const json = await res.json();
    return res.ok && !!json.success;
  } catch (err) {
    console.error('leaveGroup network error:', err);
    return false;
  }
}
