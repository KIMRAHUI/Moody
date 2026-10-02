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
 * 그룹 플레이리스트 초대 코드 생성/조회
 */
export async function getOrCreateGroupInviteCode(
  playlistId: string,
  ownerId: string
): Promise<string | null> {
  const { data: existing } = await supabase
    .from('mood_groups')
    .select('invite_code')
    .eq('playlist_id', playlistId)
    .maybeSingle();

  if (existing?.invite_code) {
    return existing.invite_code;
  }

  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let inviteCode = '';
  for (let i = 0; i < 6; i++) {
    inviteCode += chars.charAt(Math.floor(Math.random() * chars.length));
  }

  const { data: newGroup } = await supabase
    .from('mood_groups')
    .insert([{ playlist_id: playlistId, invite_code: inviteCode, created_by: ownerId }])
    .select('id, invite_code')
    .maybeSingle();

  if (newGroup?.invite_code) {
    try {
      await supabase.from('mood_group_members').insert([{ group_id: newGroup.id, profile_id: ownerId }]);
    } catch (e) {}
    return newGroup.invite_code;
  }

  const { data: fallbackGroup } = await supabase
    .from('mood_groups')
    .insert([{ playlist_id: playlistId, invite_code: inviteCode }])
    .select('id, invite_code')
    .maybeSingle();

  return fallbackGroup?.invite_code || inviteCode;
}

/**
 * 초대 코드로 그룹 정보 사전 조회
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
 * 초대 코드로 그룹 룸에 참여
 */
export async function joinGroupByInviteCode(
  inviteCode: string,
  profileId: string
): Promise<{ playlistId: string; title: string } | null> {
  if (!inviteCode) return null;
  const rawCode = inviteCode.trim();

  let targetPlaylistId: string | null = null;
  let targetTitle = '그룹 룸';

  const { data: playlist } = await supabase
    .from('mood_playlists')
    .select('id, title, owner_id')
    .or(`share_slug.eq.${rawCode},id.eq.${rawCode}`)
    .maybeSingle();

  if (playlist) {
    targetPlaylistId = playlist.id;
    targetTitle = playlist.title;
  } else {
    const searchCodes = getGroupSearchCodes(inviteCode);
    const { data: groups } = await supabase
      .from('mood_groups')
      .select('playlist_id')
      .in('invite_code', searchCodes);

    if (groups && groups.length > 0) {
      targetPlaylistId = groups[0].playlist_id;
    }
  }

  if (!targetPlaylistId) {
    const { data: fallbackPl } = await supabase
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

  if (!targetPlaylistId) return null;

  let { data: group } = await supabase
    .from('mood_groups')
    .select('id')
    .eq('playlist_id', targetPlaylistId)
    .maybeSingle();

  if (!group) {
    await getOrCreateGroupInviteCode(targetPlaylistId, profileId);
    const { data: g } = await supabase
      .from('mood_groups')
      .select('id')
      .eq('playlist_id', targetPlaylistId)
      .maybeSingle();
    group = g;
  }

  if (group) {
    const { data: existingMember } = await supabase
      .from('mood_group_members')
      .select('id')
      .eq('group_id', group.id)
      .eq('profile_id', profileId)
      .maybeSingle();

    if (!existingMember) {
      await supabase.from('mood_group_members').insert([{ group_id: group.id, profile_id: profileId }]);
    }
  }

  const { data: existingSaved } = await supabase
    .from('mood_user_saved_playlists')
    .select('id')
    .eq('profile_id', profileId)
    .eq('playlist_id', targetPlaylistId)
    .maybeSingle();

  if (!existingSaved) {
    await supabase.from('mood_user_saved_playlists').insert([
      { profile_id: profileId, playlist_id: targetPlaylistId, section_type: 'group_room' },
    ]);
  }

  return { playlistId: targetPlaylistId, title: targetTitle };
}

/**
 * 그룹 룸 탈퇴
 */
export async function leaveGroup(
  playlistId: string,
  profileId: string,
  deleteMyTracks: boolean
): Promise<boolean> {
  try {
    const { data: group } = await supabase
      .from('mood_groups')
      .select('id, created_by')
      .eq('playlist_id', playlistId)
      .maybeSingle();

    if (group) {
      await supabase
        .from('mood_group_members')
        .delete()
        .eq('group_id', group.id)
        .eq('profile_id', profileId);
    }

    await supabase
      .from('mood_user_saved_playlists')
      .delete()
      .eq('playlist_id', playlistId)
      .eq('profile_id', profileId);

    if (deleteMyTracks) {
      try {
        const { data: contribs } = await supabase
          .from('mood_track_contributors')
          .select('playlist_track_id')
          .eq('profile_id', profileId);

        if (contribs && contribs.length > 0) {
          const trackIds = contribs.map((c) => c.playlist_track_id);
          await supabase
            .from('mood_playlist_tracks')
            .delete()
            .in('id', trackIds);

          await supabase
            .from('mood_track_contributors')
            .delete()
            .eq('profile_id', profileId);
        }
      } catch (err) {
        console.warn('mood_track_contributors cleanup skipped:', err);
      }

      try {
        await supabase
          .from('mood_playlist_tracks')
          .delete()
          .eq('playlist_id', playlistId)
          .eq('added_by', profileId);
      } catch (err) {
        console.warn('added_by track cleanup skipped:', err);
      }
    }

    if (group) {
      const { data: remainingMembers } = await supabase
        .from('mood_group_members')
        .select('profile_id')
        .eq('group_id', group.id)
        .order('joined_at', { ascending: true });

      if (!remainingMembers || remainingMembers.length === 0) {
        await supabase.from('mood_playlists').delete().eq('id', playlistId);
      } else if (group.created_by === profileId) {
        const nextHostId = remainingMembers[0].profile_id;
        await supabase
          .from('mood_groups')
          .update({ created_by: nextHostId })
          .eq('id', group.id);

        await supabase
          .from('mood_playlists')
          .update({ owner_id: nextHostId })
          .eq('id', playlistId);

        try {
          await supabase.rpc('transfer_group_host_on_leave', {
            p_group_id: group.id,
            p_leaving_user_id: profileId,
          });
        } catch (rpcErr) {}
      }
    }

    return true;
  } catch (err) {
    console.error('leaveGroup exception:', err);
    return false;
  }
}
