'use client';

import React, { useState, useEffect, useRef } from 'react';
import { EmotionLabel, Playlist, Track } from '@/lib/music/types';
import {
  fetchUserSavedPlaylists,
  createPlaylistWithTracks,
  updatePlaylistPublicStatus,
  deletePlaylistsBatch,
  removeTracksFromPlaylist,
  updatePlaylistTitleByOwner,
  leaveGroup,
} from '@/lib/supabase/services';
import { DEFAULT_COVER_FALLBACK } from '@/lib/music/itunesAdapter';
import {
  Plus,
  X,
  Trash2,
  Play,
  Pause,
  Folder,
  Sparkles,
  ChevronDown,
  ChevronUp,
  Globe,
  Lock,
  Users,
  CheckSquare,
  Square,
  Shuffle,
  Repeat,
  Repeat1,
  AlertTriangle,
  Siren,
  LogOut,
  Edit3,
} from 'lucide-react';
import Modal from '@/components/common/Modal';
import ReportModal from '@/components/common/ReportModal';

const CATEGORIES = ['전체', '일반', '새벽 감성', '드라이브', '운동', '작업/공부'];

interface LibraryViewProps {
  currentUser?: any;
  onPlayPlaylist?: (playlist: Playlist) => void;
  onPlayTrack?: (track: Track, sourceName?: string) => void;
  onPlayPlaylistTracks?: (tracks: Track[], initialIndex?: number, sourceName?: string) => void;
}

export const LibraryView: React.FC<LibraryViewProps> = ({
  currentUser,
  onPlayTrack,
  onPlayPlaylistTracks,
}) => {
  const [selectedCategory, setSelectedCategory] = useState<string>('전체');
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  // Inline Audio Player State
  const [inlineQueue, setInlineQueue] = useState<Track[]>([]);
  const [playingPlaylistId, setPlayingPlaylistId] = useState<string | null>(null);
  const [currentTrackIndex, setCurrentTrackIndex] = useState(0);
  const [isPlayingInline, setIsPlayingInline] = useState(false);
  // 반복 재생 모드: 'off' = 마지막 곡까지 다 들으면 정지(기존 기본 동작),
  // 'all' = 큐 전체 반복, 'one' = 지금 재생 중인 곡만 무한 반복.
  const [repeatMode, setRepeatMode] = useState<'off' | 'all' | 'one'>('off');
  const audioRef = useRef<HTMLAudioElement | null>(null);

  // Track selection state per playlist: { [playlistId]: Set<trackId> }
  const [selectedTracksMap, setSelectedTracksMap] = useState<Record<string, Set<string>>>({});

  // Modal State
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newCategory, setNewCategory] = useState('일반');
  // 새 플레이리스트를 그룹 룸으로 만들지 여부. 전체 공개 여부는 생성 시점에
  // 묻지 않고(항상 비공개로 생성), 라이브러리 목록의 공개/비공개 토글에서
  // 나중에 바꿀 수 있다.
  const [isNewGroup, setIsNewGroup] = useState(false);
  const [expandedPlaylistId, setExpandedPlaylistId] = useState<string | null>(null);
  const [modalNotice, setModalNotice] = useState<{ title: string; description: string } | null>(null);
  const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null);
  const [reportTargetPlaylist, setReportTargetPlaylist] = useState<Playlist | null>(null);
  const [leaveTargetGroup, setLeaveTargetGroup] = useState<Playlist | null>(null);

  // 플레이리스트 제목 변경 전용 상태
  const [editingTitlePlaylistId, setEditingTitlePlaylistId] = useState<string | null>(null);
  const [editTitleInput, setEditTitleInput] = useState<string>('');
  const [isSavingEditTitle, setIsSavingEditTitle] = useState(false);

  const handleStartEditTitle = (e: React.MouseEvent, playlist: Playlist) => {
    e.stopPropagation();
    setEditingTitlePlaylistId(playlist.id);
    setEditTitleInput(playlist.title || '');
  };

  const handleSaveEditTitle = async (playlistId: string) => {
    if (!currentUser || !editTitleInput.trim()) return;
    setIsSavingEditTitle(true);
    try {
      const ok = await updatePlaylistTitleByOwner(playlistId, currentUser.id, editTitleInput.trim());
      if (ok) {
        setModalNotice({
          title: '이름 변경 완료',
          description: '플레이리스트 이름이 수정되었습니다.',
        });
        setEditingTitlePlaylistId(null);
        loadLibrary();
      } else {
        setModalNotice({
          title: '오류 발생',
          description: '플레이리스트 이름 변경 중 문제가 발생했습니다.',
        });
      }
    } catch (err) {
      console.error('Save edit title error:', err);
    } finally {
      setIsSavingEditTitle(false);
    }
  };

  const handleConfirmLeaveGroup = async (deleteMyTracks: boolean) => {
    if (!leaveTargetGroup || !currentUser) return;
    const targetId = leaveTargetGroup.id;
    setLeaveTargetGroup(null);

    const ok = await leaveGroup(targetId, currentUser.id, deleteMyTracks);
    if (ok) {
      setModalNotice({
        title: '그룹 룸 탈퇴 완료',
        description: '그룹 룸에서 정상적으로 퇴장하였습니다.',
      });
      loadLibrary();
    } else {
      setModalNotice({
        title: '오류 발생',
        description: '그룹 룸 탈퇴 중 문제가 발생했습니다. 다시 시도해주세요.',
      });
    }
  };

  // Mandatory Title Change Modal state for PENDING playlists
  const pendingPlaylist = playlists.find(
    (pl) => (pl.ownerId === currentUser?.id || (pl as any).owner_id === currentUser?.id) && pl.titleStatus === 'PENDING'
  );
  const [pendingTitleInput, setPendingTitleInput] = useState('');
  const [isUpdatingTitle, setIsUpdatingTitle] = useState(false);

  useEffect(() => {
    if (pendingPlaylist) {
      setPendingTitleInput(pendingPlaylist.title || '');
    }
  }, [pendingPlaylist?.id]);

  const handleUpdatePendingTitleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingPlaylist || !currentUser || !pendingTitleInput.trim()) return;

    setIsUpdatingTitle(true);
    try {
      const ok = await updatePlaylistTitleByOwner(pendingPlaylist.id, currentUser.id, pendingTitleInput.trim());
      if (ok) {
        setModalNotice({
          title: '보관함 제목 변경 완료',
          description: '보관함 제목이 수정되어 제재 조치가 해제되었습니다.',
        });
        loadLibrary();
      }
    } catch (err) {
      console.error('Update pending title error:', err);
    } finally {
      setIsUpdatingTitle(false);
    }
  };

  const getElapsedDaysText = (sentAtStr?: string) => {
    if (!sentAtStr) return '0일 차';
    const sentAt = new Date(sentAtStr);
    const now = new Date();
    const diffTime = Math.abs(now.getTime() - sentAt.getTime());
    const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24));
    return `${diffDays}일 차`;
  };

  const loadLibrary = async () => {
    if (!currentUser) return;
    setIsLoading(true);
    const data = await fetchUserSavedPlaylists(currentUser.id);
    setPlaylists(data);
    setIsLoading(false);
  };

  useEffect(() => {
    loadLibrary();
  }, [currentUser]);

  // Audio effect for inline playback
  const currentTrack = inlineQueue[currentTrackIndex] || null;

  useEffect(() => {
    if (audioRef.current && currentTrack) {
      audioRef.current.src = currentTrack.previewUrl;
      if (isPlayingInline) {
        audioRef.current.play().catch((e) => console.warn('Inline autoplay handled:', e));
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
    // 한곡 반복: 지금 곡을 처음부터 다시 재생한다.
    if (repeatMode === 'one') {
      if (audioRef.current) {
        audioRef.current.currentTime = 0;
        audioRef.current.play().catch((e) => console.warn('Repeat-one replay handled:', e));
      }
      return;
    }
    if (currentTrackIndex < inlineQueue.length - 1) {
      setCurrentTrackIndex((prev) => prev + 1);
    } else if (repeatMode === 'all') {
      // 전체 반복: 큐 끝까지 다 들으면 처음 곡으로 돌아간다.
      setCurrentTrackIndex(0);
    } else {
      setIsPlayingInline(false);
    }
  };

  // 반복 모드를 반복 없음 → 전체 반복 → 한곡 반복 순으로 순환 전환한다.
  const handleToggleRepeat = (e: React.MouseEvent) => {
    e.stopPropagation();
    setRepeatMode((prev) => (prev === 'off' ? 'all' : prev === 'all' ? 'one' : 'off'));
  };

  // Play single playlist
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
      onPlayPlaylistTracks(list, 0, playlist.title || '플레이리스트');
      setPlayingPlaylistId(playlist.id);
      return;
    }

    if (playingPlaylistId === playlist.id && inlineQueue.length > 0 && !shuffle) {
      toggleInlinePlay();
      return;
    }

    setPlayingPlaylistId(playlist.id);
    setInlineQueue(list);
    setCurrentTrackIndex(0);
    setIsPlayingInline(true);
  };

  // Toggle Public / Private status
  const handleTogglePublic = async (e: React.MouseEvent, playlistId: string, currentPublic: boolean) => {
    e.stopPropagation();
    const nextPublic = !currentPublic;
    const ok = await updatePlaylistPublicStatus(playlistId, nextPublic, currentUser?.id);
    if (ok) {
      setPlaylists((prev) =>
        prev.map((pl) => (pl.id === playlistId ? { ...pl, isPublic: nextPublic } : pl))
      );
    }
  };

  // Filtered Playlists by Category
  const filteredPlaylists = playlists.filter((pl) => {
    if (selectedCategory === '전체') return true;
    return pl.category === selectedCategory;
  });

  // Track selection helpers
  const isTrackSelected = (playlistId: string, trackId: string) => {
    return selectedTracksMap[playlistId]?.has(trackId) || false;
  };

  const toggleTrackSelection = (playlistId: string, trackId: string) => {
    setSelectedTracksMap((prev) => {
      const currentSet = new Set(prev[playlistId] || []);
      if (currentSet.has(trackId)) {
        currentSet.delete(trackId);
      } else {
        currentSet.add(trackId);
      }
      return { ...prev, [playlistId]: currentSet };
    });
  };

  const isAllTracksSelected = (playlist: Playlist) => {
    if (!playlist.tracks || playlist.tracks.length === 0) return false;
    const currentSet = selectedTracksMap[playlist.id];
    if (!currentSet) return false;
    return playlist.tracks.every((t) => currentSet.has(String(t.id)));
  };

  const toggleSelectAllTracks = (playlist: Playlist) => {
    if (!playlist.tracks || playlist.tracks.length === 0) return;
    const allSelected = isAllTracksSelected(playlist);
    setSelectedTracksMap((prev) => {
      const nextSet = new Set<string>();
      if (!allSelected) {
        playlist.tracks.forEach((t) => nextSet.add(String(t.id)));
      }
      return { ...prev, [playlist.id]: nextSet };
    });
  };

  const getSelectedTrackCount = (playlistId: string) => {
    return selectedTracksMap[playlistId]?.size || 0;
  };

  // Single Track Deletion
  const handleDeleteSingleTrack = async (playlistId: string, trackId: string) => {
    const ok = await removeTracksFromPlaylist(playlistId, [trackId], currentUser?.id);
    if (ok) {
      setPlaylists((prev) =>
        prev.map((pl) => {
          if (pl.id === playlistId) {
            return {
              ...pl,
              tracks: pl.tracks.filter((t) => String(t.id) !== trackId),
            };
          }
          return pl;
        })
      );
      setSelectedTracksMap((prev) => {
        const currentSet = new Set(prev[playlistId] || []);
        currentSet.delete(trackId);
        return { ...prev, [playlistId]: currentSet };
      });
    }
  };

  // Selected Tracks Batch Deletion
  const handleDeleteSelectedTracks = async (playlistId: string) => {
    const selectedSet = selectedTracksMap[playlistId];
    if (!selectedSet || selectedSet.size === 0) return;

    const trackIdsToDelete = Array.from(selectedSet);
    const ok = await removeTracksFromPlaylist(playlistId, trackIdsToDelete, currentUser?.id);
    if (ok) {
      setPlaylists((prev) =>
        prev.map((pl) => {
          if (pl.id === playlistId) {
            return {
              ...pl,
              tracks: pl.tracks.filter((t) => !selectedSet.has(String(t.id))),
            };
          }
          return pl;
        })
      );
      setSelectedTracksMap((prev) => ({
        ...prev,
        [playlistId]: new Set(),
      }));
    }
  };

  // Create Playlist
  const handleCreatePlaylist = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) return;
    if (!newTitle.trim()) return;

    try {
      const created = await createPlaylistWithTracks({
        ownerId: currentUser.id,
        title: newTitle.trim(),
        category: newCategory,
        moodTag: 'neutral',
        isPublic: false,
        isGroup: isNewGroup,
      });

      if (created) {
        setIsCreateModalOpen(false);
        setNewTitle('');
        setModalNotice({ title: '플레이리스트 생성', description: '새 플레이리스트가 성공적으로 생성되었습니다.' });
        loadLibrary();
      }
    } catch (err) {
      console.error('Create playlist error:', err);
    }
  };

  // Delete Single Playlist
  const handleDeleteSingle = (e: React.MouseEvent, playlistId: string) => {
    e.stopPropagation();
    setDeleteTargetId(playlistId);
  };

  const handleDeleteConfirm = async () => {
    if (!currentUser || !deleteTargetId) return;
    await deletePlaylistsBatch([deleteTargetId], currentUser.id);
    setDeleteTargetId(null);
    loadLibrary();
  };

  const toggleExpand = (e: React.MouseEvent, playlistId: string) => {
    e.stopPropagation();
    setExpandedPlaylistId(expandedPlaylistId === playlistId ? null : playlistId);
  };

  return (
    <div className="w-full max-w-4xl mx-auto px-3 sm:px-6 pt-4 sm:pt-6 pb-16 text-white font-sans flex flex-col flex-1 min-h-[calc(100vh-160px)]">
      <audio
        ref={audioRef}
        onEnded={handleTrackEnded}
      />

      {/* 1. 상단 컨트롤 헤더 바 */}
      <div className="flex items-center justify-between gap-3 mb-4 bg-white/15 backdrop-blur-2xl transform-gpu p-3 rounded-2xl border border-white/30 shadow-lg select-none">
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-black bg-black text-white border border-white/40 shadow-md">
            <Folder className="w-4 h-4" />
            <span>내 플레이리스트</span>
          </div>
        </div>

        <button
          onClick={() => {
            const isGuest = currentUser?.auth_provider === 'pin' || currentUser?.id?.startsWith('guest_');
            if (isGuest) {
              setModalNotice({ title: '게스트 이용 제한', description: '게스트 모드에서는 새 플레이리스트 생성이 제한됩니다. 소셜 로그인을 통해 이용해 주세요.' });
              return;
            }
            setIsCreateModalOpen(true);
          }}
          className="flex items-center gap-1.5 bg-black hover:bg-black/80 text-white text-xs font-black px-4 py-2 rounded-xl border border-white/30 shadow-lg active:scale-95 transition-all cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>새 플레이리스트</span>
        </button>
      </div>

      {/* 2. 카테고리 필터 바 (깔끔한 탭 버튼) */}
      <div className="flex items-center justify-start gap-1.5 mb-4 bg-white/15 backdrop-blur-2xl transform-gpu p-2.5 sm:p-3 rounded-2xl border border-white/30 shadow-md shrink-0 select-none overflow-x-auto [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {CATEGORIES.map((cat) => (
          <button
            key={cat}
            onClick={() => setSelectedCategory(cat)}
            className={`px-3.5 sm:px-4 py-1.5 rounded-full text-xs font-semibold transition-all border whitespace-nowrap cursor-pointer ${
              selectedCategory === cat
                ? 'bg-white text-black font-extrabold border-white shadow-md scale-105'
                : 'bg-white/10 text-white/80 border-white/20 hover:bg-white/20 hover:text-white'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      {/* 3. 메인 플레이리스트 리스트 뷰 */}
      {!currentUser ? (
        <div className="flex-1 flex flex-col items-center justify-center my-auto py-12">
          <div className="max-w-md w-full text-center py-10 px-6 sm:px-8 bg-white/15 backdrop-blur-2xl rounded-3xl border border-white/35 shadow-[0_25px_60px_0_rgba(0,0,0,0.4)] my-auto select-none">
            <Sparkles className="w-10 h-10 text-white mx-auto mb-3 animate-bounce" />
            <h3 className="text-sm sm:text-base font-bold text-white">로그인이 필요한 서비스입니다.</h3>
            <p className="text-xs text-white/75 mt-1.5 leading-relaxed break-keep">
              로그인 후 나만의 맞춤 플레이리스트를 채우고 재생목록을 자유롭게 관리해 보세요!
            </p>
          </div>
        </div>
      ) : filteredPlaylists.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center my-auto py-12">
          <div className="max-w-md w-full text-center py-10 px-6 sm:px-8 bg-white/15 backdrop-blur-2xl rounded-3xl border border-white/35 shadow-[0_25px_60px_0_rgba(0,0,0,0.4)] my-auto select-none">
            <Folder className="w-10 h-10 text-white/40 mx-auto mb-3" />
            <h3 className="text-sm sm:text-base font-bold text-white">저장된 플레이리스트가 없습니다.</h3>
            <p className="text-xs text-white/75 mt-1.5 leading-relaxed break-keep">
              상단 [새 플레이리스트] 버튼이나 음원 검색 모달에서 플레이리스트에 담아보세요!
            </p>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredPlaylists.map((pl) => {
            const isExpanded = expandedPlaylistId === pl.id;
            const coverTrack = pl.tracks && pl.tracks[0];
            const coverImage = coverTrack?.albumCoverUrl || DEFAULT_COVER_FALLBACK;

            const isPlaylistActive = playingPlaylistId === pl.id;
            const isThisPlaylistPlaying = isPlaylistActive && isPlayingInline;
            const isMyPlaylist = !!currentUser?.id && (pl.ownerId === currentUser.id || (pl as any).owner_id === currentUser.id);

            return (
              <div
                key={pl.id}
                className="bg-white/15 backdrop-blur-2xl transform-gpu rounded-2xl border transition-colors overflow-hidden group select-none border-white/30 hover:border-white/50 shadow-md"
              >
                {/* 플레이리스트 카드 행 */}
                <div
                  onClick={(e) => toggleExpand(e, pl.id)}
                  className="p-3 sm:p-4 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5 sm:gap-3 cursor-pointer"
                >
                  <div className="flex items-center gap-2.5 sm:gap-3.5 min-w-0 flex-1">
                    {/* 커버 아트 */}
                    <div className="relative w-11 h-11 sm:w-14 sm:h-14 rounded-xl overflow-hidden border border-white/30 shrink-0 shadow-md">
                      <img
                        src={coverImage}
                        alt={pl.title}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                      />
                      <div className="absolute inset-0 bg-black/20" />
                    </div>

                    {/* 플레이리스트 정보 */}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1 sm:gap-1.5 flex-wrap">
                        <span className="text-[9px] sm:text-[10px] font-mono font-bold uppercase tracking-wider px-1.5 sm:px-2 py-0.5 rounded-full bg-white/20 text-white border border-white/30 shrink-0">
                          {pl.category}
                        </span>

                        {pl.isGroup && (
                          <span className="text-[9px] sm:text-[10px] font-bold px-1.5 sm:px-2 py-0.5 rounded-full bg-teal-500/30 text-teal-200 border border-teal-400/40 flex items-center gap-1 shrink-0">
                            <Users className="w-2.5 h-2.5 sm:w-3 sm:h-3 text-teal-300" />
                            <span>그룹 룸 ({pl.memberCount || 1}명)</span>
                          </span>
                        )}

                        {/* 공개/비공개 조절 토글 버튼 */}
                        <button
                          onClick={(e) => handleTogglePublic(e, pl.id, !!pl.isPublic)}
                          className={`text-[9px] sm:text-[10px] font-bold px-1.5 sm:px-2 py-0.5 rounded-full border transition-all flex items-center gap-1 cursor-pointer ${
                            pl.isPublic
                              ? 'bg-black text-white border-white/50'
                              : 'bg-white/10 text-white/70 border-white/20 hover:bg-white/25'
                          }`}
                          title="클릭하여 둘러보기 공개/비공개 전환"
                        >
                          {pl.isPublic ? <Globe className="w-2.5 h-2.5 sm:w-3 sm:h-3 text-white" /> : <Lock className="w-2.5 h-2.5 sm:w-3 sm:h-3 text-white/70" />}
                          <span>{pl.isPublic ? `전체 공개` : '비공개'}</span>
                        </button>
                      </div>

                      {editingTitlePlaylistId === pl.id ? (
                        <div className="flex items-center gap-1.5 mt-1" onClick={(e) => e.stopPropagation()}>
                          <input
                            type="text"
                            value={editTitleInput}
                            onChange={(e) => setEditTitleInput(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') handleSaveEditTitle(pl.id);
                              if (e.key === 'Escape') setEditingTitlePlaylistId(null);
                            }}
                            className="text-xs sm:text-sm font-bold bg-white/20 border border-white/40 rounded-xl px-2.5 py-1 text-white outline-none focus:border-white shadow-inner flex-1 min-w-0"
                            autoFocus
                          />
                          <button
                            onClick={() => handleSaveEditTitle(pl.id)}
                            disabled={isSavingEditTitle}
                            className="px-2.5 py-1 rounded-xl bg-black text-white text-xs font-bold border border-white/30 hover:bg-black/80 cursor-pointer shrink-0"
                          >
                            저장
                          </button>
                          <button
                            onClick={() => setEditingTitlePlaylistId(null)}
                            className="px-2.5 py-1 rounded-xl bg-white/10 text-white/80 hover:text-white text-xs font-bold border border-white/20 cursor-pointer shrink-0"
                          >
                            취소
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-1.5 mt-1 truncate">
                          <h3 className="text-xs sm:text-sm font-bold text-white truncate drop-shadow-xs">
                            {pl.title}
                          </h3>
                          {isMyPlaylist && (
                            <button
                              onClick={(e) => handleStartEditTitle(e, pl)}
                              className="p-1 text-white/70 hover:text-white transition-colors cursor-pointer shrink-0"
                              title="플레이리스트 이름 변경"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      )}
                      <p className="text-[10px] sm:text-[11px] text-white/70 font-medium truncate mt-0.5">
                        총 {pl.tracks.length}곡 • {pl.ownerNickname || currentUser?.nickname || '익명'}
                      </p>
                    </div>
                  </div>

                  {/* 컨트롤 버튼 */}
                  <div className="flex items-center justify-end sm:justify-start gap-1.5 sm:gap-2 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-white/10 w-full sm:w-auto">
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
                      title={isThisPlaylistPlaying ? '일시정지' : '현재 페이지에서 재생'}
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

                    {isMyPlaylist && (
                      <button
                        onClick={(e) => handleStartEditTitle(e, pl)}
                        className="p-1.5 sm:p-2.5 bg-white/20 hover:bg-white/35 text-white rounded-xl border border-white/30 active:scale-95 transition-all shadow-md cursor-pointer"
                        title="플레이리스트 이름 변경"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                    )}

                    {!isMyPlaylist && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          setReportTargetPlaylist(pl);
                        }}
                        className="p-1.5 sm:p-2.5 bg-red-500/20 hover:bg-red-500/40 text-red-200 rounded-full border border-red-400/40 transition-colors cursor-pointer flex items-center gap-1 text-xs font-bold"
                        title="신고하기"
                      >
                        <Siren className="w-3.5 h-3.5 text-red-300" />
                      </button>
                    )}

                    {pl.isGroup && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          setLeaveTargetGroup(pl);
                        }}
                        className="p-1.5 sm:p-2.5 bg-amber-500/20 hover:bg-amber-500/40 text-amber-200 rounded-xl border border-amber-400/40 transition-colors cursor-pointer"
                        title="그룹 룸 나가기"
                      >
                        <LogOut className="w-3.5 h-3.5 text-amber-300" />
                      </button>
                    )}

                    {isMyPlaylist && (
                      <button
                        onClick={(e) => handleDeleteSingle(e, pl.id)}
                        className="p-1.5 sm:p-2.5 bg-red-600/30 hover:bg-red-600/60 text-white rounded-xl border border-red-400/50 transition-colors cursor-pointer"
                        title="플레이리스트 전체 삭제"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}

                    <button
                      onClick={(e) => toggleExpand(e, pl.id)}
                      className="p-1.5 sm:p-2.5 bg-white/15 hover:bg-white/25 text-white rounded-xl border border-white/30 transition-colors cursor-pointer"
                    >
                      {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>

                {/* 펼쳐지는 수록곡 트랙 목록 섹션 */}
                {isExpanded && (
                  <div className="px-3 sm:px-4 pb-3 sm:pb-4 pt-2 border-t border-white/20 bg-black/20 backdrop-blur-sm space-y-2 animate-fadeIn">
                    {/* 수록곡 트랙 헤더: 트랙 수 + 수록곡 모두 선택 + 선택 삭제 */}
                    <div className="flex items-center justify-between px-1 mb-2 select-none">
                      <p className="text-[11px] font-bold text-white/80">
                        수록곡 트랙 ({pl.tracks.length}곡)
                      </p>

                      {pl.tracks.length > 0 && (
                        <div className="flex items-center gap-2">
                          {/* 수록곡 모두 선택 버튼 */}
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleSelectAllTracks(pl);
                            }}
                            className="flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/25 text-white border border-white/25 cursor-pointer transition-all"
                          >
                            {isAllTracksSelected(pl) ? (
                              <CheckSquare className="w-3.5 h-3.5 text-white" />
                            ) : (
                              <Square className="w-3.5 h-3.5 text-white/60" />
                            )}
                            <span>{isAllTracksSelected(pl) ? '선택 해제' : '모두 선택'}</span>
                          </button>

                          {/* 선택 수록곡 삭제 버튼 */}
                          {getSelectedTrackCount(pl.id) > 0 && (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDeleteSelectedTracks(pl.id);
                              }}
                              className="flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-lg bg-red-600/80 hover:bg-red-600 text-white border border-red-400 shadow-md cursor-pointer transition-all"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>선택 삭제 ({getSelectedTrackCount(pl.id)})</span>
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    {/* 수록곡 리스트 */}
                    {pl.tracks.length === 0 ? (
                      <p className="text-xs text-white/60 py-4 text-center">담긴 수록곡이 없습니다.</p>
                    ) : (
                      pl.tracks.map((track, i) => {
                        const trackIdStr = String(track.id);
                        const isTrackChecked = isTrackSelected(pl.id, trackIdStr);
                        const isTrackActive = currentTrack?.id === track.id;
                        const isTrackPlaying = isTrackActive && isPlayingInline;

                        return (
                          <div
                            key={`${track.id}-${i}`}
                            className={`flex items-center justify-between p-2 sm:p-2.5 rounded-xl border transition-all select-none ${
                              isTrackChecked
                                ? 'bg-white/20 border-white/60 shadow-sm'
                                : 'bg-white/10 hover:bg-white/20 border-white/20'
                            }`}
                          >
                            <div className="flex items-center gap-2.5 truncate flex-1 min-w-0">
                              {/* 수록곡 개별 선택 체크박스 */}
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  toggleTrackSelection(pl.id, trackIdStr);
                                }}
                                className="p-1 text-white/80 hover:text-white shrink-0 cursor-pointer"
                              >
                                {isTrackChecked ? (
                                  <CheckSquare className="w-4 h-4 text-white" />
                                ) : (
                                  <Square className="w-4 h-4 text-white/50" />
                                )}
                              </button>

                              <span className="text-[10px] font-black text-white/60 w-5 text-center shrink-0">
                                {String(i + 1).padStart(2, '0')}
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

                            {/* 오른쪽 액션: 재생 버튼 + 수록곡 개별 삭제 버튼 */}
                            <div className="flex items-center gap-1.5 shrink-0 ml-2">
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if (onPlayTrack) {
                                    onPlayTrack(track, pl.title || '플레이리스트');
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

                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleDeleteSingleTrack(pl.id, trackIdStr);
                                }}
                                className="p-1.5 bg-red-600/30 hover:bg-red-600/70 text-white/90 hover:text-white rounded-lg border border-red-400/40 cursor-pointer transition-colors"
                                title="이 수록곡 삭제"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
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

      {/* 새 플레이리스트 생성 모달 */}
      {isCreateModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-md p-4 animate-in fade-in duration-200 select-none">
          <div className="relative w-full max-w-sm overflow-hidden rounded-3xl border border-white/35 bg-white/20 p-6 text-white shadow-[0_25px_60px_0_rgba(0,0,0,0.4)] backdrop-blur-2xl space-y-4">
            {/* Top-Right Circular Close Button (Matches NicknameSetupModal) */}
            <button
              onClick={() => setIsCreateModalOpen(false)}
              aria-label="닫기"
              className="absolute right-4 top-4 z-10 flex h-8 w-8 items-center justify-center rounded-full border border-white/30 bg-white/15 text-sm text-white/80 transition hover:bg-white/30 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>

            {/* Header */}
            <div className="pb-2 border-b border-white/20 pr-8">
              <h3 className="text-base font-black text-white tracking-tight drop-shadow">
                새 플레이리스트 생성
              </h3>
            </div>

            <form onSubmit={handleCreatePlaylist} className="space-y-4 pt-1">
              <div>
                <label className="text-xs font-bold text-white/80 block mb-1.5">제목</label>
                <input
                  type="text"
                  placeholder="예: 새벽에 듣기 좋은 믹스"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  className="w-full text-xs p-3 rounded-2xl bg-white/10 border border-white/30 text-white placeholder-white/50 focus:border-white focus:bg-white/20 outline-none font-bold shadow-inner"
                  required
                />
              </div>

              <div>
                <label className="text-xs font-bold text-white/80 block mb-1.5">카테고리</label>
                <select
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value)}
                  className="w-full text-xs p-3 rounded-2xl bg-white/10 border border-white/30 text-white focus:border-white focus:bg-white/20 outline-none font-bold cursor-pointer"
                >
                  {CATEGORIES.filter((c) => c !== '전체').map((cat) => (
                    <option key={cat} value={cat} className="bg-neutral-900 text-white font-bold">
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-xs font-bold text-white/80 block mb-1.5">플레이리스트 유형</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setIsNewGroup(false)}
                    className={`p-2.5 rounded-2xl border text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                      !isNewGroup ? 'bg-white border-white text-black font-black shadow-lg scale-105' : 'bg-white/10 border-white/20 text-white/80 hover:bg-white/20'
                    }`}
                  >
                    <Lock className="w-3.5 h-3.5" />
                    <span>개인 (추천)</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setIsNewGroup(true)}
                    className={`p-2.5 rounded-2xl border text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                      isNewGroup ? 'bg-white border-white text-black font-black shadow-lg scale-105' : 'bg-white/10 border-white/20 text-white/80 hover:bg-white/20'
                    }`}
                  >
                    <Users className="w-3.5 h-3.5" />
                    <span>그룹 룸</span>
                  </button>
                </div>
              </div>

              {/* Single Full-Width Primary Action Button (Matches NicknameSetupModal) */}
              <div className="pt-2">
                <button
                  type="submit"
                  className="w-full rounded-2xl bg-[#1A1A1A] py-3.5 text-sm font-extrabold text-white shadow-[0_10px_24px_-6px_rgba(0,0,0,0.6)] transition hover:bg-black active:scale-[0.98] cursor-pointer"
                >
                  생성하기
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 플레이리스트 삭제 확인 모달 */}
      <Modal
        isOpen={!!deleteTargetId}
        onClose={() => setDeleteTargetId(null)}
        title="플레이리스트 삭제"
        description="정말로 이 플레이리스트를 보관함에서 삭제하시겠습니까?"
        confirmText="삭제"
        cancelText="닫기"
        variant="danger"
        onConfirm={handleDeleteConfirm}
      />

      {/* 안내 알림 모달 */}
      <Modal
        isOpen={!!modalNotice}
        onClose={() => setModalNotice(null)}
        title={modalNotice?.title || ''}
        description={modalNotice?.description || ''}
        confirmText="확인"
        onConfirm={() => setModalNotice(null)}
      />

      {/* 필수 보관함 이름 변경 모달 (3일 시한 경고 대상 보관함) */}
      {pendingPlaylist && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-md select-none">
          <div className="relative w-full max-w-sm overflow-hidden rounded-3xl border border-white/35 bg-white/20 p-6 text-white shadow-[0_25px_60px_0_rgba(0,0,0,0.4)] backdrop-blur-2xl">
            {/* Header */}
            <div className="mb-4 text-center">
              <div className="inline-flex items-center gap-1 text-xs font-semibold px-3 py-1 rounded-full border border-amber-300/40 bg-amber-500/20 text-amber-200 shadow-sm mb-2">
                보관함 이름 변경 요청
              </div>
              <h3 className="text-base font-black text-white tracking-tight drop-shadow truncate">
                "{pendingPlaylist.title}"
              </h3>
            </div>

            {/* Red warning alert box */}
            <div className="mb-4 rounded-2xl border border-red-400/40 bg-red-500/25 p-3 text-xs font-bold text-red-200 flex items-start gap-2 shadow-sm">
              <AlertTriangle className="h-4 w-4 shrink-0 text-red-300 mt-0.5" />
              <div className="space-y-1">
                <span>※ 서비스 규정에 어긋나는 보관함 이름이므로 변경 요청 발송 후 3일 안에 변경하지 않으면 보관함이 삭제 처리됩니다.</span>
                <div className="text-[11px] font-mono text-red-300 font-extrabold pt-0.5">
                  (경과: {getElapsedDaysText(pendingPlaylist.warningSentAt)} / 3일 이내)
                </div>
              </div>
            </div>

            <form onSubmit={handleUpdatePendingTitleSubmit} className="space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-white/80">
                  새 보관함 이름 입력
                </label>
                <input
                  type="text"
                  value={pendingTitleInput}
                  onChange={(e) => setPendingTitleInput(e.target.value)}
                  placeholder="새 보관함 이름을 입력해 주세요"
                  maxLength={30}
                  className="w-full rounded-2xl border border-white/30 bg-white/15 px-4 py-3 text-sm text-white placeholder-white/50 shadow-inner outline-none transition focus:border-white/60 focus:bg-white/25 font-bold"
                  required
                />
              </div>

              {/* Single Full-Width Primary Action Button */}
              <div className="pt-2">
                <button
                  type="submit"
                  disabled={isUpdatingTitle || !pendingTitleInput.trim()}
                  className="w-full rounded-2xl bg-[#1A1A1A] py-3.5 text-sm font-extrabold text-white shadow-[0_10px_24px_-6px_rgba(0,0,0,0.6)] transition hover:bg-black active:scale-[0.98] cursor-pointer disabled:opacity-50"
                >
                  {isUpdatingTitle ? '저장 중...' : '보관함 이름 변경 완료'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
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

      {/* Group Leave Modal (Modal 2 design) */}
      {leaveTargetGroup && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 select-none">
          <div
            onClick={() => setLeaveTargetGroup(null)}
            className="absolute inset-0 bg-black/40 backdrop-blur-md"
          />
          <div className="relative w-full max-w-sm overflow-hidden rounded-3xl border border-white/35 bg-white/20 p-6 text-white shadow-[0_25px_60px_0_rgba(0,0,0,0.4)] backdrop-blur-2xl">
            {/* Top-Right Circular Close Icon */}
            <button
              onClick={() => setLeaveTargetGroup(null)}
              aria-label="닫기"
              className="absolute right-4 top-4 z-10 flex h-8 w-8 items-center justify-center rounded-full border border-white/30 bg-white/15 text-sm text-white/80 transition hover:bg-white/30 hover:text-white cursor-pointer"
            >
              ✕
            </button>

            {/* Header */}
            <div className="mb-4 text-center">
              <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full border border-amber-400/40 bg-amber-500/20 text-amber-300 shadow-inner">
                <LogOut className="h-6 w-6" />
              </div>
              <h3 className="text-lg font-bold text-white">그룹 룸 나가기</h3>
              <p className="mt-1 text-xs text-white/70">
                '{leaveTargetGroup.title}' 그룹 룸에서 탈퇴합니다.
              </p>
            </div>

            {(() => {
              const isSoloMember =
                typeof leaveTargetGroup.memberCount === 'number' &&
                leaveTargetGroup.memberCount <= 1;

              if (isSoloMember) {
                return (
                  <div className="space-y-3 pt-2">
                    <p className="text-center text-xs font-semibold text-white/90">
                      마지막 멤버예요. 나가면 이 그룹 룸과 담긴 곡이 모두 삭제됩니다.
                    </p>

                    <button
                      onClick={() => handleConfirmLeaveGroup(false)}
                      className="w-full py-3.5 bg-red-600/80 hover:bg-red-700 font-extrabold rounded-2xl shadow-lg transition-all text-white text-sm cursor-pointer border border-red-400/40"
                    >
                      방 삭제하고 나가기
                    </button>
                  </div>
                );
              }

              const myTracks = (leaveTargetGroup.tracks || []).filter(
                (t) => t.addedBy === currentUser?.id
              );
              const hasMyTracks = myTracks.length > 0;

              return (
                <div className="space-y-3 pt-2">
                  <p className="text-center text-xs font-semibold text-white/90">
                    {hasMyTracks
                      ? `내가 담은 곡 (${myTracks.length}곡)이 있어요. 어떻게 할까요?`
                      : '정말로 그룹 룸에서 탈퇴하시겠습니까?'}
                  </p>

                  <button
                    onClick={() => handleConfirmLeaveGroup(false)}
                    className="w-full py-3.5 bg-[#1A1A1A] hover:bg-black font-extrabold rounded-2xl shadow-lg transition-all text-white text-sm cursor-pointer border border-white/20"
                  >
                    {hasMyTracks ? '내 곡은 그대로 두고 나가기' : '그룹 룸 나가기'}
                  </button>

                  {hasMyTracks && (
                    <button
                      onClick={() => handleConfirmLeaveGroup(true)}
                      className="w-full py-3.5 bg-red-600/80 hover:bg-red-700 font-extrabold rounded-2xl shadow-lg transition-all text-white text-sm cursor-pointer border border-red-400/40"
                    >
                      내 곡도 같이 빼고 나가기
                    </button>
                  )}
                </div>
              );
            })()}
          </div>
        </div>
      )}
    </div>
  );
};

export default LibraryView;
