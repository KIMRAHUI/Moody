import { supabase } from '../client';
import { EmotionLabel, Playlist, Track } from '../../music/types';

/**
 * 둘러보기 (Explore) 공개 플레이리스트 목록 조회 (랭킹순 / 최신순 - 브라우저 조회 전용)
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
      mood_playlist_tracks(*, mood_track_contributors(profile_id)),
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
      tracks: (row.mood_playlist_tracks || []).map((t: any) => {
        const contributor = Array.isArray(t.mood_track_contributors)
          ? t.mood_track_contributors[0]
          : t.mood_track_contributors;
        return {
          id: t.itunes_track_id,
          playlistTrackId: t.id,
          addedBy: contributor?.profile_id,
          title: t.title,
          artist: t.artist,
          albumCoverUrl: t.album_cover_url,
          previewUrl: t.preview_url,
        };
      }),
      createdAt: row.created_at,
    };
  });
}

/**
 * 플레이리스트 좋아요 (하트 ❤️) 토글 함수 (서버 API 호출)
 */
export async function toggleLikePlaylist(_profileId: string, playlistId: string): Promise<boolean> {
  try {
    const res = await fetch(`/api/playlists/${playlistId}/like`, {
      method: 'POST',
    });
    const json = await res.json();
    if (!res.ok || !json.success) {
      console.error('toggleLikePlaylist API error:', json.error);
      return false;
    }
    return !!json.isLiked;
  } catch (err) {
    console.error('toggleLikePlaylist network error:', err);
    return false;
  }
}

/**
 * 플레이리스트 내 보관함으로 스크랩 / 담기 (서버 API 호출)
 */
export async function savePlaylistToLibrary(_profileId: string, playlistId: string, sectionType: string = 'scraped'): Promise<boolean> {
  try {
    const res = await fetch(`/api/playlists/${playlistId}/save`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sectionType }),
    });
    const json = await res.json();
    if (!res.ok || !json.success) {
      console.error('savePlaylistToLibrary API error:', json.error);
      return false;
    }
    return true;
  } catch (err) {
    console.error('savePlaylistToLibrary network error:', err);
    return false;
  }
}

/**
 * 플레이리스트 + 트랙 + 보관함 연동 통합 DB 저장 (서버 API 호출)
 */
export async function createPlaylistWithTracks(params: {
  ownerId?: string;
  title: string;
  category?: string;
  moodTag?: EmotionLabel;
  isPublic?: boolean;
  isGroup?: boolean;
  tracks?: Track[];
}): Promise<Playlist | null> {
  try {
    const res = await fetch('/api/playlists', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    const json = await res.json();
    if (!res.ok || !json.success || !json.playlist) {
      console.error('createPlaylistWithTracks API error:', json.error);
      return null;
    }
    return json.playlist;
  } catch (err) {
    console.error('createPlaylistWithTracks network error:', err);
    return null;
  }
}

/**
 * 내 보관함 플레이리스트 목록 조회 (브라우저 조회 전용)
 */
export async function fetchUserSavedPlaylists(profileId: string): Promise<Playlist[]> {
  const { data: savedData, error: savedErr } = await supabase
    .from('mood_user_saved_playlists')
    .select(`
      section_type,
      mood_playlists(
        *,
        mood_profiles(nickname),
        mood_playlist_tracks(*, mood_track_contributors(profile_id)),
        mood_groups(invite_code, mood_group_members(id))
      )
    `)
    .eq('profile_id', profileId);

  const { data: ownedData, error: ownedErr } = await supabase
    .from('mood_playlists')
    .select(`
      *,
      mood_profiles(nickname),
      mood_playlist_tracks(*, mood_track_contributors(profile_id)),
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
            .map((t: any) => {
              const contributor = Array.isArray(t.mood_track_contributors)
                ? t.mood_track_contributors[0]
                : t.mood_track_contributors;
              return {
                id: t.itunes_track_id,
                playlistTrackId: t.id,
                addedBy: contributor?.profile_id,
                title: t.title,
                artist: t.artist,
                albumCoverUrl: t.album_cover_url,
                previewUrl: t.preview_url,
              };
            }),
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
            .map((t: any) => {
              const contributor = Array.isArray(t.mood_track_contributors)
                ? t.mood_track_contributors[0]
                : t.mood_track_contributors;
              return {
                id: t.itunes_track_id,
                playlistTrackId: t.id,
                addedBy: contributor?.profile_id,
                title: t.title,
                artist: t.artist,
                albumCoverUrl: t.album_cover_url,
                previewUrl: t.preview_url,
              };
            }),
          createdAt: pl.created_at,
        });
      }
    });
  }

  return Array.from(playlistMap.values());
}

/**
 * 기존 플레이리스트에 단일 음원 추가 (서버 API 호출)
 */
export async function addTrackToExistingPlaylist(
  playlistId: string,
  track: Track
): Promise<{ success: boolean; duplicate?: boolean }> {
  try {
    const res = await fetch(`/api/playlists/${playlistId}/tracks`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ track }),
    });
    const json = await res.json();
    if (!res.ok || !json.success) {
      return { success: false, duplicate: !!json.duplicate };
    }
    return { success: true };
  } catch (err) {
    console.error('addTrackToExistingPlaylist network error:', err);
    return { success: false };
  }
}

/**
 * 플레이리스트 공개/비공개 상태 토글 업데이트 (서버 API 호출)
 */
export async function updatePlaylistPublicStatus(playlistId: string, isPublic: boolean, _ownerId?: string): Promise<boolean> {
  try {
    const res = await fetch(`/api/playlists/${playlistId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ isPublic }),
    });
    const json = await res.json();
    return res.ok && !!json.success;
  } catch (err) {
    console.error('updatePlaylistPublicStatus network error:', err);
    return false;
  }
}

/**
 * 선택한 플레이리스트 일괄 삭제 (서버 API 호출)
 */
export async function deletePlaylistsBatch(playlistIds: string[], _profileId?: string): Promise<boolean> {
  if (!playlistIds || playlistIds.length === 0) return true;
  try {
    const res = await fetch('/api/playlists/batch-delete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ playlistIds }),
    });
    const json = await res.json();
    return res.ok && !!json.success;
  } catch (err) {
    console.error('deletePlaylistsBatch network error:', err);
    return false;
  }
}

/**
 * 플레이리스트 내 수록곡 트랙 삭제 (서버 API 호출)
 */
export async function removeTracksFromPlaylist(
  playlistId: string,
  trackIds: (string | number)[],
  _ownerId?: string
): Promise<boolean> {
  if (!playlistId || !trackIds || trackIds.length === 0) return true;
  try {
    const res = await fetch(`/api/playlists/${playlistId}/tracks`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ trackIds }),
    });
    const json = await res.json();
    return res.ok && !!json.success;
  } catch (err) {
    console.error('removeTracksFromPlaylist network error:', err);
    return false;
  }
}

/**
 * [소유자용] 플레이리스트 보관함 제목 변경 완료 (서버 API 호출)
 */
export async function updatePlaylistTitleByOwner(
  playlistId: string,
  _ownerId: string,
  newTitle: string
): Promise<boolean> {
  try {
    const res = await fetch(`/api/playlists/${playlistId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: newTitle }),
    });
    const json = await res.json();
    return res.ok && !!json.success;
  } catch (err) {
    console.error('updatePlaylistTitleByOwner network error:', err);
    return false;
  }
}

/**
 * 모든 플레이리스트의 좋아요 카운트 및 하트 매핑 데이터 초기화 (관리자 API 호출)
 */
export async function resetAllPlaylistLikes(): Promise<boolean> {
  try {
    const res = await fetch('/api/admin/reset-likes', {
      method: 'POST',
    });
    const json = await res.json();
    return res.ok && !!json.success;
  } catch (err) {
    console.error('resetAllPlaylistLikes network error:', err);
    return false;
  }
}
