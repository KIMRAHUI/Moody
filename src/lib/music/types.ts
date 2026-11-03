export type EmotionLabel = 'angry' | 'disgust' | 'fear' | 'happy' | 'neutral' | 'sad' | 'surprise';

export interface Track {
  id: string;
  playlistTrackId?: string;
  addedBy?: string;
  title: string;
  artist: string;
  albumCoverUrl: string;
  previewUrl: string; // 30-second MP3 preview audio link
  genreName?: string;
  releaseDate?: string;
}

export interface Playlist {
  id: string;
  ownerId?: string;
  ownerNickname?: string;
  title: string;
  description?: string;
  moodTag: EmotionLabel;
  category?: string;
  isPublic?: boolean;
  isGroup?: boolean;
  inviteCode?: string;
  shareSlug?: string;
  memberCount?: number;
  sectionType?: string;
  likeCount?: number;
  savedCount?: number;
  isLikedByMe?: boolean;
  isSavedByMe?: boolean;
  llmComment?: string;
  titleStatus?: string;
  warningSentAt?: string;
  tracks: Track[];
  createdAt?: string;
}

export interface PlaylistReport {
  id: string;
  reporterId: string;
  reporterNickname?: string;
  reportedPlaylistId: string;
  reportedPlaylistTitle?: string;
  reportedProfileId?: string;
  reportedProfileNickname?: string;
  reasonCategory: string;
  reasonDetail?: string;
  status: 'PENDING' | 'RESOLVED' | 'DISMISSED';
  createdAt: string;
}

/**
 * 음원 서비스 추상화 인터페이스 (MusicAdapter)
 */
export interface MusicAdapter {
  searchTracksByEmotion(emotion: EmotionLabel, limit?: number): Promise<Track[]>;
  searchTracksByQuery(query: string, limit?: number): Promise<Track[]>;
}
