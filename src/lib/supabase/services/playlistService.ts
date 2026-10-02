import { supabase } from '../client';
import { EmotionLabel, Playlist, Track } from '../../music/types';

/**
 * 둘러보기 (Explore) 공개 플레이리스트 목록 조회 (랭킹순 / 최신순)
 */
export async function fetchExplorePlaylists(
  moodFilter?: EmotionLabel | 'all',
  currentUserId?: string
): Promise<Playlist[]> {
  let query = supabase
    .from('mood_playlists')
    .select(
      `
      *,
      mood_profiles(nickname, avatar_url),
      mood_playlist_tracks(*),
      mood_groups(invite_code, mood_group_members(id))
    `
    )
    .eq('is_public', true)
    .order('like_count', { ascending: false })
    .order('saved_count', { ascending: false });

  if (moodFilter && moodFilter !== 'all') {
    query = query.eq('mood_tag', moodFilter);
  }

  const { data, error } = await query;
  if (error) {
    console.error('Fetch explore playlists error:', error);
    return [];
  }

  let likedSet = new Set<string>();
  if (currentUserId) {
    const { data: likesData } = await supabase
      .from('mood_playlist_likes')
      .select('playlist_id')
      .eq('profile_id', currentUserId);
    if (likesData) {
      likesData.forEach((item: any) => likedSet.add(item.playlist_id));
    }
  }

  return (data || []).map((row: any) => {
    const groupObj = Array.isArray(row.mood_groups) ? row.mood_groups[0] : row.mood_groups;
    const members = groupObj?.mood_group_members;
    const mCount = Array.isArray(members) ? members.length : 1;

    return {
      id: row.id,
      ownerId: row.owner_id,
      ownerNickname: row.mood_profiles?.nickname || '익명',
      title: row.title,
      description: row.description,
      moodTag: row.mood_tag as EmotionLabel,
      category: row.category || '일반',
      isPublic: row.is_public,
      isGroup: row.is_group,
      inviteCode: groupObj?.invite_code,
      memberCount: Math.max(mCount, 1),
      likeCount: row.like_count || 0,
      savedCount: row.saved_count || 0,
      isLikedByMe: likedSet.has(row.id),
      llmComment: row.llm_comment,
      titleStatus: row.title_status || 'COMPLETED',
      warningSentAt: row.warning_sent_at,
      tracks: (row.mood_playlist_tracks || []).map((t: any) => ({
        id: t.itunes_track_id,
        title: t.title,
        artist: t.artist,
        albumCoverUrl: t.album_cover_url,
        previewUrl: t.preview_url,
      })),
      createdAt: row.created_at,
    };
  });
}

/**
 * 플레이리스트 좋아요 (하트 ❤️) 토글 함수
 */
export async function toggleLikePlaylist(profileId: string, playlistId: string): Promise<boolean> {
  const { data: existingLike } = await supabase
    .from('mood_playlist_likes')
    .select('id')
    .eq('profile_id', profileId)
    .eq('playlist_id', playlistId)
    .single();

  let isLiked = false;
  if (existingLike) {
    await supabase.from('mood_playlist_likes').delete().eq('id', existingLike.id);
    isLiked = false;
  } else {
    await supabase.from('mood_playlist_likes').insert([{ profile_id: profileId, playlist_id: playlistId }]);
    isLiked = true;
  }

  const { count } = await supabase
    .from('mood_playlist_likes')
    .select('id', { count: 'exact', head: true })
    .eq('playlist_id', playlistId);

  await supabase
    .from('mood_playlists')
    .update({ like_count: count || 0 })
    .eq('id', playlistId);

  return isLiked;
}

/**
 * 플레이리스트 내 보관함으로 스크랩 / 담기
 */
export async function savePlaylistToLibrary(profileId: string, playlistId: string, sectionType: string = 'scraped'): Promise<boolean> {
  const { error } = await supabase.from('mood_user_saved_playlists').insert([
    {
      profile_id: profileId,
      playlist_id: playlistId,
      section_type: sectionType,
    },
  ]);

  if (!error) {
    const { count } = await supabase
      .from('mood_user_saved_playlists')
      .select('id', { count: 'exact', head: true })
      .eq('playlist_id', playlistId);

    await supabase
      .from('mood_playlists')
      .update({ saved_count: count || 0 })
      .eq('id', playlistId);

    return true;
  }
  return false;
}

/**
 * 플레이리스트 + 트랙 + 보관함 연동 통합 DB 저장
 */
export async function createPlaylistWithTracks(params: {
  ownerId: string;
  title: string;
  category?: string;
  moodTag?: EmotionLabel;
  isPublic?: boolean;
  isGroup?: boolean;
  tracks?: Track[];
}): Promise<Playlist | null> {
  const {
    ownerId,
    title,
    category = '일반',
    moodTag = 'neutral',
    isPublic = true,
    isGroup = false,
    tracks = [],
  } = params;

  try {
    const { data: newPlaylist, error: plErr } = await supabase
      .from('mood_playlists')
      .insert([
        {
          owner_id: ownerId,
          title: title.trim(),
          category: category,
          mood_tag: moodTag,
          is_public: isPublic,
          is_group: isGroup,
        },
      ])
      .select()
      .single();

    if (plErr || !newPlaylist) {
      console.error('Create playlist DB error:', plErr);
      return null;
    }

    if (tracks && tracks.length > 0) {
      const trackPayloads = tracks.map((t, idx) => ({
        playlist_id: newPlaylist.id,
        itunes_track_id: String(t.id),
        title: t.title,
        artist: t.artist,
        album_cover_url: t.albumCoverUrl || '',
        preview_url: t.previewUrl || '',
        track_order: idx + 1,
      }));

      const { error: trackErr } = await supabase
        .from('mood_playlist_tracks')
        .insert(trackPayloads);

      if (trackErr) {
        console.error('Insert tracks DB error:', trackErr);
      }
    }

    const sectionType = isGroup ? 'group_room' : 'my_created';
    await supabase.from('mood_user_saved_playlists').insert([
      {
        profile_id: ownerId,
        playlist_id: newPlaylist.id,
        section_type: sectionType,
      },
    ]);

    if (isGroup) {
      const inviteCode = Math.random().toString(36).substring(2, 8).toUpperCase();
      const { data: newGroup } = await supabase
        .from('mood_groups')
        .insert([
          {
            playlist_id: newPlaylist.id,
            invite_code: inviteCode,
            created_by: ownerId,
          },
        ])
        .select()
        .single();

      if (newGroup) {
        await supabase.from('mood_group_members').insert([
          {
            group_id: newGroup.id,
            profile_id: ownerId,
          },
        ]);
      }
    }

    return {
      id: newPlaylist.id,
      ownerId: newPlaylist.owner_id,
      title: newPlaylist.title,
      moodTag: newPlaylist.mood_tag as EmotionLabel,
      category: newPlaylist.category || '일반',
      isPublic: newPlaylist.is_public,
      isGroup: newPlaylist.is_group,
      sectionType: sectionType,
      likeCount: 0,
      savedCount: 0,
      tracks: tracks,
    };
  } catch (err) {
    console.error('createPlaylistWithTracks exception:', err);
    return null;
  }
}

/**
 * 내 보관함 플레이리스트 목록 조회
 */
export async function fetchUserSavedPlaylists(profileId: string): Promise<Playlist[]> {
  const { data: savedData, error: savedErr } = await supabase
    .from('mood_user_saved_playlists')
    .select(`
      section_type,
      mood_playlists(
        *,
        mood_profiles(nickname),
        mood_playlist_tracks(*),
        mood_groups(invite_code, mood_group_members(id))
      )
    `)
    .eq('profile_id', profileId);

  const { data: ownedData, error: ownedErr } = await supabase
    .from('mood_playlists')
    .select(`
      *,
      mood_profiles(nickname),
      mood_playlist_tracks(*),
      mood_groups(invite_code, mood_group_members(id))
    `)
    .eq('owner_id', profileId);

  if (savedErr) console.error('Fetch saved playlists error:', savedErr);
  if (ownedErr) console.error('Fetch owned playlists error:', ownedErr);

  const playlistMap = new Map<string, Playlist>();

  if (savedData) {
    savedData.forEach((item: any) => {
      const pl = item.mood_playlists;
      if (pl && pl.id) {
        const groupObj = Array.isArray(pl.mood_groups) ? pl.mood_groups[0] : pl.mood_groups;
        const members = groupObj?.mood_group_members;
        const mCount = Array.isArray(members) ? members.length : 1;

        playlistMap.set(pl.id, {
          id: pl.id,
          ownerId: pl.owner_id,
          ownerNickname: pl.mood_profiles?.nickname || '익명',
          title: pl.title,
          description: pl.description,
          moodTag: pl.mood_tag as EmotionLabel,
          category: pl.category || '일반',
          isPublic: pl.is_public,
          isGroup: pl.is_group,
          inviteCode: groupObj?.invite_code,
          memberCount: Math.max(mCount, 1),
          sectionType: item.section_type || (pl.is_group ? 'group_room' : 'my_created'),
          likeCount: pl.like_count || 0,
          savedCount: pl.saved_count || 0,
          llmComment: pl.llm_comment,
          titleStatus: pl.title_status || 'COMPLETED',
          warningSentAt: pl.warning_sent_at,
          tracks: (pl.mood_playlist_tracks || [])
            .sort((a: any, b: any) => (a.track_order || 0) - (b.track_order || 0))
            .map((t: any) => ({
              id: t.itunes_track_id,
              title: t.title,
              artist: t.artist,
              albumCoverUrl: t.album_cover_url,
              previewUrl: t.preview_url,
            })),
          createdAt: pl.created_at,
        });
      }
    });
  }

  if (ownedData) {
    ownedData.forEach((pl: any) => {
      if (pl && pl.id && !playlistMap.has(pl.id)) {
        const groupObj = Array.isArray(pl.mood_groups) ? pl.mood_groups[0] : pl.mood_groups;
        const members = groupObj?.mood_group_members;
        const mCount = Array.isArray(members) ? members.length : 1;

        playlistMap.set(pl.id, {
          id: pl.id,
          ownerId: pl.owner_id,
          ownerNickname: pl.mood_profiles?.nickname || '익명',
          title: pl.title,
          description: pl.description,
          moodTag: pl.mood_tag as EmotionLabel,
          category: pl.category || '일반',
          isPublic: pl.is_public,
          isGroup: pl.is_group,
          inviteCode: groupObj?.invite_code,
          memberCount: Math.max(mCount, 1),
          sectionType: pl.is_group ? 'group_room' : 'my_created',
          likeCount: pl.like_count || 0,
          savedCount: pl.saved_count || 0,
          llmComment: pl.llm_comment,
          titleStatus: pl.title_status || 'COMPLETED',
          warningSentAt: pl.warning_sent_at,
          tracks: (pl.mood_playlist_tracks || [])
            .sort((a: any, b: any) => (a.track_order || 0) - (b.track_order || 0))
            .map((t: any) => ({
              id: t.itunes_track_id,
              title: t.title,
              artist: t.artist,
              albumCoverUrl: t.album_cover_url,
              previewUrl: t.preview_url,
            })),
          createdAt: pl.created_at,
        });
      }
    });
  }

  return Array.from(playlistMap.values());
}

/**
 * 기존 플레이리스트에 단일 음원 추가
 */
export async function addTrackToExistingPlaylist(
  playlistId: string,
  track: Track
): Promise<{ success: boolean; duplicate?: boolean }> {
  try {
    const { data: duplicateCheck } = await supabase
      .from('mood_playlist_tracks')
      .select('id')
      .eq('playlist_id', playlistId)
      .eq('itunes_track_id', String(track.id))
      .maybeSingle();

    if (duplicateCheck) {
      return { success: false, duplicate: true };
    }

    const { data: titleDuplicateCheck } = await supabase
      .from('mood_playlist_tracks')
      .select('id')
      .eq('playlist_id', playlistId)
      .eq('title', track.title)
      .maybeSingle();

    if (titleDuplicateCheck) {
      return { success: false, duplicate: true };
    }

    const { data: existing } = await supabase
      .from('mood_playlist_tracks')
      .select('track_order')
      .eq('playlist_id', playlistId)
      .order('track_order', { ascending: false })
      .limit(1);

    const nextOrder = ((existing && existing[0]?.track_order) || 0) + 1;

    const { error } = await supabase.from('mood_playlist_tracks').insert([
      {
        playlist_id: playlistId,
        itunes_track_id: String(track.id),
        title: track.title,
        artist: track.artist,
        album_cover_url: track.albumCoverUrl || '',
        preview_url: track.previewUrl || '',
        track_order: nextOrder,
      },
    ]);

    if (error) {
      console.error('addTrackToExistingPlaylist DB error:', error);
      return { success: false };
    }
    return { success: true };
  } catch (err) {
    console.error('addTrackToExistingPlaylist exception:', err);
    return { success: false };
  }
}

/**
 * 플레이리스트 공개/비공개 상태 토글 업데이트
 */
export async function updatePlaylistPublicStatus(playlistId: string, isPublic: boolean, ownerId?: string): Promise<boolean> {
  let query = supabase
    .from('mood_playlists')
    .update({ is_public: isPublic })
    .eq('id', playlistId);

  if (ownerId) {
    query = query.eq('owner_id', ownerId);
  }

  const { data, error } = await query.select('id');

  if (error || !data || data.length === 0) {
    if (error) console.error('updatePlaylistPublicStatus error:', error);
    return false;
  }
  return true;
}

/**
 * 선택한 플레이리스트 일괄 삭제
 */
export async function deletePlaylistsBatch(playlistIds: string[], profileId: string): Promise<boolean> {
  if (!playlistIds || playlistIds.length === 0) return true;

  try {
    await supabase
      .from('mood_user_saved_playlists')
      .delete()
      .eq('profile_id', profileId)
      .in('playlist_id', playlistIds);

    await supabase
      .from('mood_playlists')
      .delete()
      .eq('owner_id', profileId)
      .in('id', playlistIds);

    return true;
  } catch (err) {
    console.error('deletePlaylistsBatch error:', err);
    return false;
  }
}

/**
 * 플레이리스트 내 수록곡 트랙 삭제
 */
export async function removeTracksFromPlaylist(
  playlistId: string,
  trackIds: (string | number)[],
  ownerId?: string
): Promise<boolean> {
  if (!playlistId || !trackIds || trackIds.length === 0) return true;
  try {
    if (ownerId) {
      const { data: pl } = await supabase
        .from('mood_playlists')
        .select('owner_id')
        .eq('id', playlistId)
        .maybeSingle();

      if (pl && pl.owner_id !== ownerId) {
        console.warn('removeTracksFromPlaylist owner mismatch');
        return false;
      }
    }

    const stringIds = trackIds.map((id) => String(id));
    const { error } = await supabase
      .from('mood_playlist_tracks')
      .delete()
      .eq('playlist_id', playlistId)
      .in('itunes_track_id', stringIds);

    if (error) {
      console.error('removeTracksFromPlaylist error:', error);
      return false;
    }
    return true;
  } catch (err) {
    console.error('removeTracksFromPlaylist exception:', err);
    return false;
  }
}

/**
 * [소유자용] 플레이리스트 보관함 제목 변경 완료
 */
export async function updatePlaylistTitleByOwner(
  playlistId: string,
  ownerId: string,
  newTitle: string
): Promise<boolean> {
  const { error } = await supabase
    .from('mood_playlists')
    .update({
      title: newTitle.trim(),
      title_status: 'COMPLETED',
      warning_sent_at: null,
    })
    .eq('id', playlistId)
    .eq('owner_id', ownerId);

  return !error;
}

/**
 * 모든 플레이리스트의 좋아요 카운트 및 하트 매핑 데이터 초기화
 */
export async function resetAllPlaylistLikes(): Promise<boolean> {
  try {
    await supabase.from('mood_playlist_likes').delete().neq('id', '00000000-0000-0000-0000-000000000000');
    await supabase.from('mood_playlists').update({ like_count: 0 }).neq('id', '00000000-0000-0000-0000-000000000000');
    return true;
  } catch (err) {
    console.error('resetAllPlaylistLikes error:', err);
    return false;
  }
}
