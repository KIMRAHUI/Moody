'use client';

import React, { useState, useEffect } from 'react';
import { X, FolderPlus, Lock, Users, AlertCircle } from 'lucide-react';
import { createPlaylistWithTracks, fetchUserSavedPlaylists, addTrackToExistingPlaylist } from '@/lib/supabase/services';
import { Playlist, Track } from '@/lib/music/types';

interface SaveToLibraryModalProps {
  isOpen: boolean;
  onClose: () => void;
  track?: Track | null;
  currentUser?: any;
  onSaved?: (title: string, visibility: string, category: string) => void;
}

const CATEGORIES = ['일반', '새벽 감성', '드라이브', '운동', '작업/공부'];

export const SaveToLibraryModal: React.FC<SaveToLibraryModalProps> = ({
  isOpen,
  onClose,
  track,
  currentUser,
  onSaved,
}) => {
  const [userPlaylists, setUserPlaylists] = useState<Playlist[]>([]);
  const [selectedPlaylistId, setSelectedPlaylistId] = useState<string>('');
  const [isCreatingNew, setIsCreatingNew] = useState<boolean>(false);
  const [visibility, setVisibility] = useState<'private' | 'group'>('private');
  const [category, setCategory] = useState<string>('일반');
  const [customTitle, setCustomTitle] = useState<string>('');
  const [isSaving, setIsSaving] = useState(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [noticeMessage, setNoticeMessage] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen && currentUser?.id) {
      fetchUserSavedPlaylists(currentUser.id).then((playlists) => {
        setUserPlaylists(playlists);
        if (playlists.length > 0) {
          setSelectedPlaylistId(playlists[0].id);
          setIsCreatingNew(false);
        } else {
          setIsCreatingNew(true);
        }
      });
    } else if (!isOpen) {
      setSelectedPlaylistId('');
      setIsCreatingNew(false);
      setCustomTitle('');
      setVisibility('private');
      setCategory('일반');
      setSuccessMessage(null);
      setNoticeMessage(null);
      setUserPlaylists([]);
    }
  }, [isOpen, currentUser?.id]);

  if (!isOpen) return null;

  const defaultTitle = track ? `${track.title} - ${track.artist}` : '나만의 무드 플레이리스트';

  const handleSelectChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const value = e.target.value;
    setNoticeMessage(null);
    if (value === 'new') {
      setIsCreatingNew(true);
      setSelectedPlaylistId('');
    } else {
      setIsCreatingNew(false);
      setSelectedPlaylistId(value);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setNoticeMessage(null);

    if (!currentUser) {
      alert('로그인이 필요한 서비스입니다.');
      return;
    }

    const isGuest = currentUser.auth_provider === 'pin' || currentUser.id?.startsWith('guest_');
    if (isGuest) {
      setNoticeMessage('게스트 모드에서는 플레이리스트 생성이 제한됩니다. 소셜 로그인을 통해 이용해 주세요.');
      return;
    }

    setIsSaving(true);

    try {
      if (!isCreatingNew && selectedPlaylistId) {
        if (track) {
          const result = await addTrackToExistingPlaylist(selectedPlaylistId, track);

          if (result.duplicate) {
            setNoticeMessage('이미 존재하는 음악이에요');
            setIsSaving(false);
            return;
          }

          if (!result.success) throw new Error('Existing playlist update failed');

          const targetPl = userPlaylists.find((p) => p.id === selectedPlaylistId);
          const targetTitle = targetPl ? targetPl.title : '기존 플레이리스트';
          setSuccessMessage(`'${targetTitle}'에 음원이 추가되었습니다.`);
          if (onSaved) onSaved(targetTitle, 'private', '일반');
        }
      } else {
        const finalTitle = customTitle.trim() || defaultTitle;
        const isPublic = false;
        const isGroup = visibility === 'group';

        const savedPlaylist = await createPlaylistWithTracks({
          ownerId: currentUser.id,
          title: finalTitle,
          category: category,
          moodTag: 'neutral',
          isPublic: isPublic,
          isGroup: isGroup,
          tracks: track ? [track] : [],
        });

        if (!savedPlaylist) {
          throw new Error('Database insertion failed');
        }

        setSuccessMessage(`'${finalTitle}' 보관함 저장 완료!`);
        if (onSaved) onSaved(finalTitle, visibility, category);
      }

      setTimeout(() => {
        setSuccessMessage(null);
        setIsSaving(false);
        onClose();
      }, 1200);
    } catch (err) {
      console.error('Save to library failed:', err);
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-md p-4 animate-in fade-in duration-200 select-none">
      <div className="relative w-full max-w-sm overflow-hidden rounded-3xl border border-white/35 bg-white/20 p-6 text-white shadow-[0_25px_60px_0_rgba(0,0,0,0.4)] backdrop-blur-2xl space-y-4">
        {/* Top-Right Circular Close Button */}
        <button
          onClick={onClose}
          aria-label="닫기"
          className="absolute right-4 top-4 z-10 flex h-8 w-8 items-center justify-center rounded-full border border-white/30 bg-white/15 text-sm text-white/80 transition hover:bg-white/30 hover:text-white cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        {/* Header */}
        <div className="flex items-center gap-2.5 pb-2 border-b border-white/20 pr-8">
          <div className="p-2 rounded-2xl bg-white/15 border border-white/30 text-white shadow-md">
            <FolderPlus className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-black text-white tracking-tight drop-shadow">
              {isCreatingNew ? '새 플레이리스트 만들기' : '플레이리스트에 저장하기'}
            </h3>
            <p className="text-xs text-white/80 font-medium mt-0.5">
              {isCreatingNew ? '새로운 무드 플레이리스트를 생성합니다.' : '공개 범위와 카테고리를 설정해 주세요.'}
            </p>
          </div>
        </div>

        {/* Track Preview Info */}
        {track && (
          <div className="flex items-center gap-3 p-3 rounded-2xl bg-white/10 border border-white/25">
            <img
              src={track.albumCoverUrl || 'https://via.placeholder.com/60'}
              alt={track.title}
              className="w-11 h-11 rounded-xl object-cover border border-white/30 shrink-0 shadow-sm"
            />
            <div className="truncate flex-1 min-w-0">
              <p className="text-xs font-bold text-white truncate">{track.title}</p>
              <p className="text-[11px] text-white/70 truncate mt-0.5">{track.artist}</p>
            </div>
          </div>
        )}

        {/* Duplicate Notice Banner */}
        {noticeMessage && (
          <div className="p-3 rounded-2xl bg-amber-500/20 border border-amber-400/40 text-xs text-amber-200 font-bold flex items-center justify-center gap-1.5 shadow-md">
            <AlertCircle className="w-4 h-4 text-amber-300 shrink-0" />
            <span>{noticeMessage}</span>
          </div>
        )}

        {/* Success Alert Banner */}
        {successMessage ? (
          <div className="py-8 text-center space-y-2">
            <FolderPlus className="w-10 h-10 text-white mx-auto animate-bounce" />
            <p className="text-sm font-bold text-white drop-shadow">{successMessage}</p>
          </div>
        ) : (
          <form onSubmit={handleSave} className="space-y-4 pt-1">
            {!isCreatingNew ? (
              <>
                {/* Playlist Select Dropdown */}
                <div>
                  <label className="text-xs font-bold text-white/80 block mb-1.5">저장할 플레이리스트 선택</label>
                  <select
                    value={selectedPlaylistId}
                    onChange={handleSelectChange}
                    className="w-full text-xs p-3 rounded-2xl bg-white/10 border border-white/30 text-white focus:border-white focus:bg-white/20 outline-none font-bold cursor-pointer"
                  >
                    {userPlaylists.map((pl) => (
                      <option key={pl.id} value={pl.id} className="bg-neutral-900 text-white font-bold">
                        [{pl.category}] {pl.title} ({pl.tracks ? pl.tracks.length : 0}곡)
                      </option>
                    ))}
                    <option value="new" className="bg-neutral-900 text-white font-bold">
                      새 플레이리스트 만들기
                    </option>
                  </select>
                </div>
              </>
            ) : (
              <>
                {/* Back to existing playlist selection button */}
                {userPlaylists.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsCreatingNew(false);
                      setSelectedPlaylistId(userPlaylists[0].id);
                    }}
                    className="text-xs text-white/80 hover:text-white underline mb-1 block cursor-pointer"
                  >
                    ← 기존 플레이리스트 선택으로 돌아가기
                  </button>
                )}

                {/* Title Input */}
                <div>
                  <label className="text-xs font-bold text-white/80 block mb-1.5">새 플레이리스트 제목</label>
                  <input
                    type="text"
                    placeholder={defaultTitle}
                    value={customTitle}
                    onChange={(e) => setCustomTitle(e.target.value)}
                    className="w-full text-xs p-3 rounded-2xl bg-white/10 border border-white/30 text-white placeholder-white/50 focus:border-white focus:bg-white/20 outline-none font-bold shadow-inner"
                  />
                </div>

                {/* Visibility Options */}
                <div>
                  <label className="text-xs font-bold text-white/80 block mb-1.5">공개 범위 설정</label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setVisibility('private')}
                      className={`flex flex-col items-center justify-center p-3 rounded-2xl border transition-all cursor-pointer ${
                        visibility === 'private'
                          ? 'bg-white border-white text-black font-black shadow-lg scale-105'
                          : 'bg-white/10 border-white/20 text-white/80 hover:bg-white/20'
                      }`}
                    >
                      <Lock className="w-4 h-4 mb-1" />
                      <span className="text-[11px]">개인 (Private)</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setVisibility('group')}
                      className={`flex flex-col items-center justify-center p-3 rounded-2xl border transition-all cursor-pointer ${
                        visibility === 'group'
                          ? 'bg-white border-white text-black font-black shadow-lg scale-105'
                          : 'bg-white/10 border-white/20 text-white/80 hover:bg-white/20'
                      }`}
                    >
                      <Users className="w-4 h-4 mb-1" />
                      <span className="text-[11px]">그룹 룸</span>
                    </button>
                  </div>
                </div>

                {/* Category Select */}
                <div>
                  <label className="text-xs font-bold text-white/80 block mb-1.5">카테고리</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full text-xs p-3 rounded-2xl bg-white/10 border border-white/30 text-white focus:border-white focus:bg-white/20 outline-none font-bold cursor-pointer"
                  >
                    {CATEGORIES.map((cat) => (
                      <option key={cat} value={cat} className="bg-neutral-900 text-white font-bold">
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
              </>
            )}

            {/* Single Full-Width Primary Action Button */}
            <div className="pt-2">
              <button
                type="submit"
                disabled={isSaving}
                className="w-full rounded-2xl bg-[#1A1A1A] py-3.5 text-sm font-extrabold text-white shadow-[0_10px_24px_-6px_rgba(0,0,0,0.6)] transition hover:bg-black active:scale-[0.98] disabled:opacity-50 cursor-pointer"
              >
                {isSaving ? '저장 중...' : '플레이리스트 저장'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};

export default SaveToLibraryModal;
