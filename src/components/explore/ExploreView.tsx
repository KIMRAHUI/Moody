'use client';

import React, { useState, useEffect, useRef } from 'react';
import { EmotionLabel, Playlist, Track } from '@/lib/music/types';
import { fetchExplorePlaylists, toggleLikePlaylist, savePlaylistToLibrary } from '@/lib/supabase/services';
import { DEFAULT_COVER_FALLBACK } from '@/lib/music/itunesAdapter';
import {
  Heart,
  BookmarkPlus,
  Disc,
  Sparkles,
  Play,
  Pause,
  Globe,
  User,
  ChevronDown,
  ChevronUp,
  Shuffle,
  Repeat,
  Repeat1,
  FolderPlus,
  Siren,
} from 'lucide-react';

import Modal from '@/components/common/Modal';
import ReportModal from '@/components/common/ReportModal';

const MOOD_FILTERS: { key: EmotionLabel | 'all'; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'happy', label: 'Happy' },
  { key: 'sad', label: 'Sad' },
  { key: 'angry', label: 'Angry' },
  { key: 'neutral', label: 'Calm' },
  { key: 'surprise', label: 'Surprise' },
  { key: 'fear', label: 'Fear' },
];

interface ExploreViewProps {
  onPlayPlaylist?: (playlist: Playlist) => void;
  onPlayTrack?: (track: Track, sourceName?: string) => void;
  onPlayPlaylistTracks?: (tracks: Track[], initialIndex?: number, sourceName?: string) => void;
  currentUser?: any;
  hideScrapButton?: boolean;
  onSaveTrackToLibrary?: (track: Track) => void;
}

export const ExploreView: React.FC<ExploreViewProps> = ({
  onPlayPlaylist,
  onPlayTrack,
  onPlayPlaylistTracks,
  currentUser,
  hideScrapButton = false,
  onSaveTrackToLibrary,
}) => {
  const [selectedMood, setSelectedMood] = useState<EmotionLabel | 'all'>('all');
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [modalNotice, setModalNotice] = useState<{ title: string; description: string } | null>(null);
  const [expandedPlaylistId, setExpandedPlaylistId] = useState<string | null>(null);
  const [reportTargetPlaylist, setReportTargetPlaylist] = useState<Playlist | null>(null);

  // Inline Audio Player State
  const [inlineQueue, setInlineQueue] = useState<Track[]>([]);
  const [playingPlaylistId, setPlayingPlaylistId] = useState<string | null>(null);
  const [currentTrackIndex, setCurrentTrackIndex] = useState(0);
  const [isPlayingInline, setIsPlayingInline] = useState(false);
  const [repeatMode, setRepeatMode] = useState<'off' | 'all' | 'one'>('off');
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const loadPlaylists = async () => {
    try {
      const data = await fetchExplorePlaylists(selectedMood, currentUser?.id);
      setPlaylists(data);
    } catch (err) {
      console.error('Fetch playlists error:', err);
    }
  };

  useEffect(() => {
    loadPlaylists();
  }, [selectedMood]);

  // Audio effect for inline playback
  const currentTrack = inlineQueue[currentTrackIndex] || null;

  useEffect(() => {
    if (audioRef.current && currentTrack) {
      audioRef.current.src = currentTrack.previewUrl;
      if (isPlayingInline) {
        audioRef.current.play().catch((e) => console.warn('Explore inline autoplay handled:', e));
      }
    }
  }, [currentTrackIndex, inlineQueue]);

  const toggleInlinePlay = () => {
    if (!audioRef.current || !currentTrack) return;
    if (isPlayingInline) {
      audioRef.current.pause();
      setIsPlayingInline(false);
    } else {
      audioRef.current.play().then(() => setIsPlayingInline(true)).catch(console.error);
    }
  };

  const handleTrackEnded = () => {
    if (repeatMode === 'one') {
      if (audioRef.current) {
        audioRef.current.currentTime = 0;
        audioRef.current.play().catch((e) => console.warn('Explore repeat-one replay handled:', e));
      }
      return;
    }
    if (currentTrackIndex < inlineQueue.length - 1) {
      setCurrentTrackIndex((prev) => prev + 1);
    } else if (repeatMode === 'all') {
      setCurrentTrackIndex(0);
    } else {
      setIsPlayingInline(false);
    }
  };

  const handleToggleRepeat = (e: React.MouseEvent) => {
    e.stopPropagation();
    setRepeatMode((prev) => (prev === 'off' ? 'all' : prev === 'all' ? 'one' : 'off'));
  };

  const handlePlayPlaylistInline = (e: React.MouseEvent, playlist: Playlist, shuffle = false) => {
    e.stopPropagation();
    if (!playlist.tracks || playlist.tracks.length === 0) {
      setModalNotice({ title: '재생 실패', description: '플레이리스트에 곡이 없습니다.' });
      return;
    }

    let list = [...playlist.tracks];
    if (shuffle) {
      list.sort(() => Math.random() - 0.5);
    }

    if (onPlayPlaylistTracks) {
      onPlayPlaylistTracks(list, 0, playlist.title || '둘러보기');
      setPlayingPlaylistId(playlist.id);
      return;
    }

    if (onPlayPlaylist) {
      onPlayPlaylist(playlist);
      return;
    }

    setPlayingPlaylistId(playlist.id);
    setInlineQueue(list);
    setCurrentTrackIndex(0);
    setIsPlayingInline(true);
  };

  const handleLike = async (playlistId: string) => {
    if (!currentUser) {
      setModalNotice({ title: '로그인 필요', description: '로그인이 필요한 기능입니다. 소셜 로그인을 통해 이용해 주세요.' });
      return;
    }
    await toggleLikePlaylist(currentUser.id, playlistId);
    loadPlaylists();
  };

  const handleScrap = async (playlistId: string) => {
    if (!currentUser) {
      setModalNotice({ title: '로그인 필요', description: '로그인이 필요한 기능입니다. 소셜 로그인을 통해 이용해 주세요.' });
      return;
    }
    const success = await savePlaylistToLibrary(currentUser.id, playlistId);
    if (success) {
      setModalNotice({ title: '플레이리스트 담기 완료', description: '내 플레이리스트에 성공적으로 담겼습니다.' });
      loadPlaylists();
    } else {
      setModalNotice({ title: '알림', description: '이미 플레이리스트에 담긴 목록입니다.' });
    }
  };

  const toggleExpand = (e: React.MouseEvent, playlistId: string) => {
    e.stopPropagation();
    setExpandedPlaylistId(expandedPlaylistId === playlistId ? null : playlistId);
  };

  return (
    <div className="w-full max-w-4xl mx-auto px-3 sm:px-6 pt-4 sm:pt-6 pb-16 text-white flex flex-col flex-1 min-h-[calc(100vh-160px)]">
      <audio
        ref={audioRef}
        onEnded={handleTrackEnded}
      />

      {/* Mood Filter Tags Header */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-4 mb-4 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden select-none border-b border-white/20 shrink-0">
        {MOOD_FILTERS.map((item) => (
          <button
            key={item.key}
            onClick={() => setSelectedMood(item.key)}
            className={`px-3.5 sm:px-4 py-1.5 rounded-full text-xs font-semibold transition-all border whitespace-nowrap cursor-pointer select-none ${
              selectedMood === item.key
                ? 'bg-white text-black font-extrabold border-white shadow-md scale-105'
                : 'bg-white/10 text-white/80 border-white/20 hover:bg-white/20 hover:text-white'
            }`}
          >
            <span>{item.label}</span>
          </button>
        ))}
      </div>

      {/* Playlists Feed */}
      {playlists.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center my-auto py-12">
          <div className="w-full max-w-md text-center bg-white/15 backdrop-blur-2xl rounded-3xl border border-white/35 p-8 sm:p-10 shadow-[0_25px_60px_0_rgba(0,0,0,0.4)] my-auto select-none">
            <h4 className="font-black text-xs tracking-widest text-white uppercase drop-shadow mb-2 select-none">
              MOODY
            </h4>
            <h3 className="text-sm sm:text-base font-bold text-white">아직 공개된 플레이리스트가 없습니다.</h3>
          </div>
        </div>
      ) : (
        /* Vertical List Format */
        <div className="space-y-3">
          {playlists.map((pl, index) => {
            const isExpanded = expandedPlaylistId === pl.id;
            const coverTrack = pl.tracks && pl.tracks[0];
            const coverImage = coverTrack?.albumCoverUrl || DEFAULT_COVER_FALLBACK;
            const isPlaylistActive = playingPlaylistId === pl.id;
            const isThisPlaylistPlaying = isPlaylistActive && isPlayingInline;
            const isMyPlaylist = !!currentUser?.id && (pl.ownerId === currentUser.id || (pl as any).owner_id === currentUser.id);
            const formattedIndex = String(index + 1).padStart(2, '0');

            return (
              <div
                key={pl.id}
                className="bg-white/15 backdrop-blur-2xl rounded-2xl border border-white/30 transition-all overflow-hidden group select-none hover:border-white/50 shadow-md"
              >
                <div
                  onClick={(e) => toggleExpand(e, pl.id)}
                  className="p-3 sm:p-4 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5 sm:gap-3 cursor-pointer"
                >
                  <div className="flex items-center gap-2.5 sm:gap-3.5 min-w-0 flex-1">
                    {/* Rank Badge */}
                    <span className="text-xs font-mono font-black text-white/90 w-5 sm:w-6 text-center shrink-0">
                      {formattedIndex}
                    </span>

                    {/* Artwork */}
                    <div className="relative w-11 h-11 sm:w-14 sm:h-14 rounded-xl overflow-hidden border border-white/30 shrink-0 shadow-md">
                      <img
                        src={coverImage}
                        alt={pl.title}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                      />
                      <div className="absolute inset-0 bg-black/20" />
                    </div>

                    {/* Info */}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1 sm:gap-1.5 flex-wrap">
                        <span className="text-[9px] sm:text-[10px] font-mono font-bold uppercase tracking-wider px-1.5 sm:px-2 py-0.5 rounded-full bg-white/20 text-white border border-white/30 shrink-0">
                          {pl.moodTag.toUpperCase()}
                        </span>
                        <span className="text-[9px] sm:text-[10px] font-bold px-1.5 sm:px-2 py-0.5 rounded-full bg-black text-white border border-white/50 flex items-center gap-1 shrink-0">
                          <Globe className="w-2.5 h-2.5 sm:w-3 sm:h-3 text-white" />
                          <span>전체 공개</span>
                        </span>
                        <span className="text-[9px] sm:text-[10px] font-bold text-white/90 px-1.5 sm:px-2 py-0.5 rounded-full bg-white/15 border border-white/20 shrink-0 flex items-center gap-1">
                          <User className="w-2.5 h-2.5 sm:w-3 sm:h-3 text-white/80" />
                          <span>{pl.ownerNickname || '익명'}</span>
                        </span>
                      </div>
                      <h3 className="text-xs sm:text-sm font-bold text-white truncate mt-1 drop-shadow-xs">
                        {pl.title}
                      </h3>
                      <p className="text-[10px] sm:text-[11px] text-white/70 font-medium truncate mt-0.5">
                        총 {pl.tracks.length}곡 • 좋아요 {pl.likeCount || 0}개
                      </p>
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="flex items-center justify-end sm:justify-start gap-1.5 sm:gap-2 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-white/10 w-full sm:w-auto">
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        handleLike(pl.id);
                      }}
                      className={`p-1.5 sm:p-2.5 rounded-full border transition-all cursor-pointer flex items-center gap-1 text-xs font-bold ${
                        pl.isLikedByMe
                          ? 'bg-rose-500/30 border-rose-400 text-rose-300 shadow-sm'
                          : 'bg-white/15 hover:bg-white/25 text-white border-white/30'
                      }`}
                      title={pl.isLikedByMe ? '좋아요 취소' : '좋아요'}
                    >
                      <Heart className={`w-3.5 h-3.5 ${pl.isLikedByMe ? 'fill-rose-400 text-rose-400' : 'fill-current'}`} />
                      <span className="hidden sm:inline">{pl.likeCount || 0}</span>
                    </button>

                    {!hideScrapButton && !isMyPlaylist && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          handleScrap(pl.id);
                        }}
                        className="p-1.5 sm:p-2.5 bg-white/15 hover:bg-white/25 text-white rounded-full border border-white/30 transition-colors cursor-pointer flex items-center gap-1 text-xs font-bold"
                        title="보관함에 담기"
                      >
                        <BookmarkPlus className="w-3.5 h-3.5 text-white" />
                      </button>
                    )}

                    {!isMyPlaylist && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          if (!currentUser) {
                            setModalNotice({ title: '로그인 필요', description: '신고 기능을 이용하려면 로그인이 필요합니다.' });
                            return;
                          }
                          setReportTargetPlaylist(pl);
                        }}
                        className="p-1.5 sm:p-2.5 bg-red-500/20 hover:bg-red-500/40 text-red-200 rounded-full border border-red-400/40 transition-colors cursor-pointer flex items-center gap-1 text-xs font-bold"
                        title="신고하기"
                      >
                        <Siren className="w-3.5 h-3.5 text-red-300" />
                      </button>
                    )}

                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        if (isPlaylistActive) {
                          toggleInlinePlay();
                        } else {
                          handlePlayPlaylistInline(e, pl, false);
                        }
                      }}
                      className={`p-1.5 sm:p-2.5 rounded-full border text-white transition-all shadow-md cursor-pointer active:scale-95 ${
                        isThisPlaylistPlaying
                          ? 'bg-black scale-105 border-white/40 shadow-black/40'
                          : 'bg-white/20 hover:bg-white/35 border-white/30'
                      }`}
                      title={isThisPlaylistPlaying ? '일시정지' : '재생하기'}
                    >
                      {isThisPlaylistPlaying ? (
                        <Pause className="w-3.5 h-3.5 fill-current" />
                      ) : (
                        <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                      )}
                    </button>

                    <button
                      onClick={(e) => handlePlayPlaylistInline(e, pl, true)}
                      className="p-1.5 sm:p-2.5 bg-white/20 hover:bg-white/35 text-white rounded-xl border border-white/30 active:scale-95 transition-all shadow-md cursor-pointer"
                      title="셔플 재생"
                    >
                      <Shuffle className="w-3.5 h-3.5" />
                    </button>

                    <button
                      onClick={handleToggleRepeat}
                      className={`p-1.5 sm:p-2.5 rounded-xl border transition-all shadow-md cursor-pointer ${
                        isPlaylistActive && repeatMode !== 'off'
                          ? 'bg-black text-white border-white/40'
                          : 'bg-white/20 hover:bg-white/35 text-white border-white/30'
                      }`}
                      title={repeatMode === 'one' ? '한곡 반복' : repeatMode === 'all' ? '전체 반복' : '반복 없음'}
                    >
                      {isPlaylistActive && repeatMode === 'one' ? <Repeat1 className="w-3.5 h-3.5" /> : <Repeat className="w-3.5 h-3.5" />}
                    </button>

                    <button
                      onClick={(e) => toggleExpand(e, pl.id)}
                      className="p-1.5 sm:p-2.5 bg-white/15 hover:bg-white/25 text-white rounded-xl border border-white/30 transition-colors cursor-pointer"
                      title="트랙 목록 보기"
                    >
                      {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>

                {/* 펼쳐지는 수록곡 트랙 목록 섹션 */}
                {isExpanded && (
                  <div className="px-3 sm:px-4 pb-3 sm:pb-4 pt-2 border-t border-white/20 bg-black/20 backdrop-blur-sm space-y-2 animate-fadeIn">
                    <div className="flex items-center justify-between px-1 mb-2 select-none">
                      <p className="text-[11px] font-bold text-white/80">
                        수록곡 트랙 ({pl.tracks ? pl.tracks.length : 0}곡)
                      </p>
                    </div>

                    {!pl.tracks || pl.tracks.length === 0 ? (
                      <p className="text-xs text-white/60 py-4 text-center">담긴 수록곡이 없습니다.</p>
                    ) : (
                      pl.tracks.map((track, i) => {
                        const isTrackActive = currentTrack?.id === track.id;
                        const isTrackPlaying = isTrackActive && isPlayingInline;
                        const trackIndexStr = String(i + 1).padStart(2, '0');

                        return (
                          <div
                            key={`${track.id}-${i}`}
                            className="flex items-center justify-between p-2 sm:p-2.5 rounded-xl border border-white/20 bg-white/10 hover:bg-white/20 transition-all select-none"
                          >
                            <div className="flex items-center gap-2.5 truncate flex-1 min-w-0">
                              <span className="text-[10px] font-mono font-black text-white/60 w-5 text-center shrink-0">
                                {trackIndexStr}
                              </span>

                              <img
                                src={track.albumCoverUrl || coverImage}
                                alt={track.title}
                                className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg object-cover border border-white/30 shrink-0"
                              />

                              <div className="truncate flex-1 min-w-0">
                                <p className="text-xs font-bold text-white truncate">{track.title}</p>
                                <p className="text-[10px] text-white/70 truncate">{track.artist}</p>
                              </div>
                            </div>

                            {/* 오른쪽 액션: 재생 버튼 + 보관함에 담기 버튼 */}
                            <div className="flex items-center gap-1.5 shrink-0 ml-2">
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if (onPlayTrack) {
                                    onPlayTrack(track, pl.title || '둘러보기');
                                    setPlayingPlaylistId(pl.id);
                                  } else if (isTrackActive) {
                                    toggleInlinePlay();
                                  } else {
                                    setInlineQueue([track]);
                                    setCurrentTrackIndex(0);
                                    setPlayingPlaylistId(pl.id);
                                    setIsPlayingInline(true);
                                  }
                                }}
                                className={`p-1.5 rounded-full text-xs cursor-pointer transition-all text-white ${
                                  isTrackPlaying
                                    ? 'bg-black scale-105 border border-white/40'
                                    : 'bg-white/20 hover:bg-white/30 border border-white/30'
                                }`}
                                title={isTrackPlaying ? '일시정지' : '이 곡 즉시 재생'}
                              >
                                {isTrackPlaying ? (
                                  <Pause className="w-3 h-3 fill-current" />
                                ) : (
                                  <Play className="w-3 h-3 fill-current ml-0.5" />
                                )}
                              </button>

                              {!isMyPlaylist && (
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    if (onSaveTrackToLibrary) {
                                      onSaveTrackToLibrary(track);
                                    } else {
                                      handleScrap(pl.id);
                                    }
                                  }}
                                  className="p-1.5 bg-white/20 hover:bg-white/35 text-white rounded-lg border border-white/30 cursor-pointer transition-colors"
                                  title="이 곡 내 보관함에 담기"
                                >
                                  <FolderPlus className="w-3 h-3" />
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Notice Modal */}
      <Modal
        isOpen={!!modalNotice}
        onClose={() => setModalNotice(null)}
        title={modalNotice?.title || ''}
        description={modalNotice?.description || ''}
        confirmText="확인"
        cancelText="닫기"
        onConfirm={() => setModalNotice(null)}
      />

      {/* Report Modal */}
      {reportTargetPlaylist && (
        <ReportModal
          isOpen={!!reportTargetPlaylist}
          onClose={() => setReportTargetPlaylist(null)}
          reporterId={currentUser?.id}
          reportedPlaylistId={reportTargetPlaylist.id}
          reportedPlaylistTitle={reportTargetPlaylist.title}
          reportedProfileId={reportTargetPlaylist.ownerId}
          onSuccess={() => {
            setModalNotice({
              title: '신고 완료',
              description: '신고가 정상 접수되었습니다. 관리자 검토 후 조치하겠습니다.',
            });
          }}
        />
      )}
    </div>
  );
};

export default ExploreView;