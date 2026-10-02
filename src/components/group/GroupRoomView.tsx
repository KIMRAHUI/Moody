'use client';

import React from 'react';
import { Users, Link as LinkIcon, UserPlus, Play, Pause, Shuffle, Repeat, Repeat1, ChevronUp, ChevronDown } from 'lucide-react';
import { DEFAULT_COVER_FALLBACK } from '@/lib/music/itunesAdapter';
import { Track } from '@/lib/music/types';

export interface GroupOwnerOption {
  key: string;
  label: string;
}

export interface GroupRoomViewProps {
  currentUser: any;
  setIsAuthModalOpen: (open: boolean) => void;
  groupAudioRef: React.RefObject<HTMLAudioElement | null>;
  handleGroupTrackEnded: () => void;
  inviteCodeInput: string;
  setInviteCodeInput: (val: string) => void;
  handleJoinGroupByInput: (e: React.FormEvent) => void;
  isJoiningGroupByInput: boolean;
  groupOwnerOptions: GroupOwnerOption[];
  selectedGroupOwnerKey: string;
  setSelectedGroupOwnerKey: (key: string) => void;
  isLoadingGroupPlaylists: boolean;
  groupPlaylists: any[];
  filteredGroupPlaylists: any[];
  expandedLibraryId: string | null;
  setExpandedLibraryId: (id: string | null) => void;
  groupPlayingPlaylistId: string | null;
  isGroupPlayingInline: boolean;
  groupRepeatMode: 'off' | 'all' | 'one';
  groupCurrentTrack: Track | null;
  handlePlayGroupPlaylistInline: (playlist: any, shuffle: boolean) => void;
  handleToggleGroupRepeat: (e: React.MouseEvent) => void;
  handleCopyGroupInviteLink: (playlist: any) => void;
  handlePlayGroupTrack: (playlist: any, track: Track) => void;
}

export function GroupRoomView({
  currentUser,
  setIsAuthModalOpen,
  groupAudioRef,
  handleGroupTrackEnded,
  inviteCodeInput,
  setInviteCodeInput,
  handleJoinGroupByInput,
  isJoiningGroupByInput,
  groupOwnerOptions,
  selectedGroupOwnerKey,
  setSelectedGroupOwnerKey,
  isLoadingGroupPlaylists,
  groupPlaylists,
  filteredGroupPlaylists,
  expandedLibraryId,
  setExpandedLibraryId,
  groupPlayingPlaylistId,
  isGroupPlayingInline,
  groupRepeatMode,
  groupCurrentTrack,
  handlePlayGroupPlaylistInline,
  handleToggleGroupRepeat,
  handleCopyGroupInviteLink,
  handlePlayGroupTrack,
}: GroupRoomViewProps) {
  const isGuestUser = !currentUser || currentUser?.auth_provider === 'pin' || currentUser?.id?.startsWith('guest_');

  if (isGuestUser) {
    return (
      <div className="w-full max-w-4xl mx-auto px-3 sm:px-6 pt-4 sm:pt-6 pb-16 text-white flex flex-col flex-1 min-h-[calc(100vh-160px)]">
        <div className="flex-1 flex flex-col items-center justify-center my-auto py-12">
          <div className="w-full max-w-md text-center bg-white/15 backdrop-blur-2xl rounded-3xl border border-white/35 p-8 sm:p-10 shadow-[0_25px_60px_0_rgba(0,0,0,0.4)] my-auto select-none">
            <Users className="w-12 h-12 sm:w-14 sm:h-14 text-teal-300 mx-auto mb-4 animate-bounce" />
            <h3 className="text-sm sm:text-base font-bold text-white mb-2">소셜 로그인이 필요한 서비스입니다.</h3>
            <p className="text-xs text-white/75 leading-relaxed mb-6">
              그룹 룸 참여 및 공유 기능은 소셜 로그인 후 이용하실 수 있습니다.
            </p>
            <button
              onClick={() => setIsAuthModalOpen(true)}
              className="px-6 py-2.5 rounded-full text-xs font-black bg-white text-black hover:bg-white/90 shadow-lg active:scale-95 transition-all cursor-pointer"
            >
              소셜 로그인하기
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full max-w-4xl mx-auto px-3 sm:px-6 pt-4 sm:pt-6 pb-16 text-white flex flex-col flex-1 min-h-[calc(100vh-160px)]">
      <audio
        ref={groupAudioRef as any}
        onEnded={handleGroupTrackEnded}
      />

      {/* 1. 상단 컨트롤 바: 그룹 룸 뱃지 및 초대 코드/링크 입력 폼 */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5 mb-4 bg-white/15 backdrop-blur-2xl transform-gpu p-3 rounded-2xl border border-white/30 shadow-lg select-none">
        <div className="flex items-center gap-2 shrink-0">
          <div className="flex items-center gap-2 px-3.5 py-1.5 sm:px-4 sm:py-2 rounded-xl text-xs font-extrabold bg-white/25 text-white border border-white/40 backdrop-blur-md shadow-md">
            <Users className="w-4 h-4 text-teal-300" />
            <span>그룹 룸</span>
          </div>
        </div>

        {/* 초대 코드 및 링크 입력 참여 폼 */}
        <form onSubmit={handleJoinGroupByInput} className="flex items-center gap-2 flex-1 max-w-full sm:max-w-md">
          <div className="relative flex-1 min-w-0">
            <LinkIcon className="w-3.5 h-3.5 absolute left-3.5 top-1/2 -translate-y-1/2 text-white/60" />
            <input
              type="text"
              value={inviteCodeInput}
              onChange={(e) => setInviteCodeInput(e.target.value)}
              placeholder="초대 코드 또는 링크 입력"
              className="w-full pl-9 pr-3 py-2 rounded-xl text-xs bg-white/20 text-white placeholder-white/60 border border-white/35 focus:outline-none focus:border-white focus:bg-white/30 transition-all shadow-inner"
            />
          </div>
          <button
            type="submit"
            disabled={isJoiningGroupByInput || !inviteCodeInput.trim()}
            className="px-4 py-2 rounded-xl text-xs font-bold bg-white/30 hover:bg-white/45 text-white border border-white/40 disabled:opacity-40 transition-all shrink-0 cursor-pointer flex items-center gap-1.5 shadow-md active:scale-95"
          >
            {isJoiningGroupByInput ? (
              <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
            ) : (
              <UserPlus className="w-3.5 h-3.5 text-teal-300" />
            )}
            <span>참여</span>
          </button>
        </form>
      </div>

      {/* 2. 방장(DJ) 닉네임 필터 바 */}
      {groupOwnerOptions.length > 0 && (
        <div className="flex items-center justify-start gap-1.5 mb-4 bg-white/15 backdrop-blur-2xl transform-gpu p-2.5 sm:p-3 rounded-2xl border border-white/30 shadow-md shrink-0 select-none overflow-x-auto [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <button
            onClick={() => setSelectedGroupOwnerKey('전체')}
            className={`px-3.5 sm:px-4 py-1.5 rounded-full text-xs font-semibold transition-all border whitespace-nowrap cursor-pointer ${
              selectedGroupOwnerKey === '전체'
                ? 'bg-white text-black font-extrabold border-white shadow-md scale-105'
                : 'bg-white/10 text-white/80 border-white/20 hover:bg-white/20 hover:text-white'
            }`}
          >
            전체
          </button>
          {groupOwnerOptions.map((owner) => (
            <button
              key={owner.key}
              onClick={() => setSelectedGroupOwnerKey(owner.key)}
              className={`px-3.5 sm:px-4 py-1.5 rounded-full text-xs font-semibold transition-all border whitespace-nowrap cursor-pointer ${
                selectedGroupOwnerKey === owner.key
                  ? 'bg-white text-black font-extrabold border-white shadow-md scale-105'
                  : 'bg-white/10 text-white/80 border-white/20 hover:bg-white/20 hover:text-white'
              }`}
            >
              {owner.label}
            </button>
          ))}
        </div>
      )}

      {isLoadingGroupPlaylists ? (
        <div className="flex-1 flex flex-col items-center justify-center py-16">
          <div className="w-8 h-8 border-3 border-white border-t-transparent rounded-full animate-spin mb-3" />
          <span className="text-xs font-bold text-white/85">그룹 룸 플레이리스트를 불러오는 중...</span>
        </div>
      ) : groupPlaylists.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center my-auto py-12">
          <div className="w-full max-w-md text-center bg-white/15 backdrop-blur-2xl rounded-3xl border border-white/35 p-8 sm:p-10 shadow-[0_25px_60px_0_rgba(0,0,0,0.4)] my-auto select-none">
            <Users className="w-12 h-12 sm:w-14 sm:h-14 text-teal-300 mx-auto mb-4 animate-bounce" />
            <h3 className="text-sm sm:text-base font-bold text-white mb-2">아직 생성된 그룹 룸 플레이리스트가 없습니다.</h3>
            <p className="text-xs text-white/70">음원을 보관함에 저장할 때 공개 범위를 "그룹 룸"으로 설정해 보세요.</p>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredGroupPlaylists.map((pl: any) => {
            const coverTrack = pl.tracks && pl.tracks[0];
            const coverImage = coverTrack?.albumCoverUrl || DEFAULT_COVER_FALLBACK;
            const isExpanded = expandedLibraryId === pl.id;
            const ownerName = pl.ownerNickname || currentUser?.nickname || '방장';
            const isGroupPlaylistActive = groupPlayingPlaylistId === pl.id;
            const isThisGroupPlaylistPlaying = isGroupPlaylistActive && isGroupPlayingInline;
            const isMyGroup = !!currentUser?.id && pl.ownerId === currentUser.id;

            return (
              <div
                key={pl.id}
                className="bg-white/15 backdrop-blur-2xl transform-gpu rounded-2xl border border-white/30 p-3 sm:p-4 shadow-[0_4px_16px_0_rgba(0,0,0,0.15)] transition-colors group"
              >
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
                  {/* 플레이리스트 정보 및 뱃지 */}
                  <div
                    onClick={() => setExpandedLibraryId(isExpanded ? null : pl.id)}
                    className="flex items-center gap-3.5 truncate flex-1 min-w-0 cursor-pointer select-none"
                  >
                    <div className="relative w-12 h-12 sm:w-14 sm:h-14 rounded-xl overflow-hidden border border-white/30 shrink-0 shadow-md">
                      <img
                        src={coverImage}
                        alt={pl.title}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                      />
                      <div className="absolute inset-0 bg-black/20" />
                    </div>

                    <div className="truncate flex-1 min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border shrink-0 ${
                          isMyGroup
                            ? 'bg-teal-500/30 text-teal-200 border-teal-500/40'
                            : 'bg-amber-500/25 text-amber-200 border-amber-400/40'
                        }`}>
                          {ownerName}
                        </span>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-white/20 text-white border border-white/30 shrink-0">
                          {pl.category || '일반'}
                        </span>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-teal-500/20 text-teal-200 border border-teal-400/35 flex items-center gap-1 shrink-0 shadow-xs" title="현재 참여 중인 그룹 멤버 수">
                          <Users className="w-3 h-3 text-teal-300" />
                          <span>{pl.memberCount || 1}명</span>
                        </span>
                      </div>
                      <h3 className="text-xs sm:text-sm font-bold text-white truncate mt-1 drop-shadow-xs">
                        {pl.title}
                      </h3>
                      <p className="text-[11px] text-white/70 font-medium truncate mt-0.5">
                        총 {pl.tracks ? pl.tracks.length : 0}곡 {isMyGroup && pl.inviteCode ? `• 초대코드: ${pl.inviteCode}` : ''}
                      </p>
                    </div>
                  </div>

                  {/* 플레이리스트 제어 및 초대 링크 복사 버튼 */}
                  <div className="flex items-center justify-end gap-1.5 sm:gap-2 shrink-0 pt-2 sm:pt-0 border-t border-white/10 sm:border-t-0">
                    {/* 순차 재생 버튼 (그룹 룸 페이지 안에서 바로 재생) */}
                    <button
                      onClick={() => handlePlayGroupPlaylistInline(pl, false)}
                      className={`p-2 sm:p-2.5 rounded-full border text-white transition-all shadow-md cursor-pointer active:scale-95 ${
                        isThisGroupPlaylistPlaying
                          ? 'bg-black scale-105 border-white/40 shadow-black/40'
                          : 'bg-white/20 hover:bg-white/35 border-white/30'
                      }`}
                      title={isThisGroupPlaylistPlaying ? '일시정지' : '재생하기'}
                    >
                      {isThisGroupPlaylistPlaying ? (
                        <Pause className="w-3.5 h-3.5 fill-current" />
                      ) : (
                        <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                      )}
                    </button>

                    {/* 셔플 재생 버튼 */}
                    <button
                      onClick={() => handlePlayGroupPlaylistInline(pl, true)}
                      className="p-2 sm:p-2.5 bg-white/20 hover:bg-white/35 text-white rounded-xl border border-white/30 active:scale-95 transition-all shadow-md cursor-pointer"
                      title="셔플 재생"
                    >
                      <Shuffle className="w-3.5 h-3.5" />
                    </button>

                    {/* 반복 재생 버튼 (반복 없음 → 전체 반복 → 한곡 반복 순환) */}
                    <button
                      onClick={handleToggleGroupRepeat}
                      className={`p-2 sm:p-2.5 rounded-xl border transition-all shadow-md cursor-pointer ${
                        isGroupPlaylistActive && groupRepeatMode !== 'off'
                          ? 'bg-black text-white border-white/40'
                          : 'bg-white/20 hover:bg-white/35 text-white border-white/30'
                      }`}
                      title={groupRepeatMode === 'one' ? '한곡 반복' : groupRepeatMode === 'all' ? '전체 반복' : '반복 없음'}
                    >
                      {isGroupPlaylistActive && groupRepeatMode === 'one' ? <Repeat1 className="w-3.5 h-3.5" /> : <Repeat className="w-3.5 h-3.5" />}
                    </button>

                    {/* 초대 링크 복사 버튼 (방장 본인에게만 노출) */}
                    {isMyGroup && (
                      <button
                        onClick={() => handleCopyGroupInviteLink(pl)}
                        className="px-2.5 py-2 bg-teal-500/20 hover:bg-teal-500/35 text-teal-200 rounded-xl border border-teal-500/40 text-[11px] font-bold transition-colors cursor-pointer"
                        title="초대 링크 복사"
                      >
                        초대링크
                      </button>
                    )}

                    {/* 목록 펼치기/접기 버튼 */}
                    <button
                      onClick={() => setExpandedLibraryId(isExpanded ? null : pl.id)}
                      className="p-2 sm:p-2.5 bg-white/15 hover:bg-white/25 text-white rounded-xl border border-white/30 transition-colors cursor-pointer"
                      title="트랙 목록 보기"
                    >
                      {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>

                {/* 펼쳐졌을 때 트랙 목록 및 개별 곡 재생 */}
                {isExpanded && pl.tracks && pl.tracks.length > 0 && (
                  <div className="mt-3 pt-3 border-t border-white/20 space-y-2">
                    {pl.tracks.map((tr: Track, tIdx: number) => {
                      const isThisGroupTrackPlaying = isGroupPlaylistActive && isGroupPlayingInline && groupCurrentTrack?.id === tr.id;
                      return (
                        <div key={tr.id || tIdx} className="flex items-center justify-between gap-2 p-2 rounded-xl bg-white/10 border border-white/15 text-xs">
                          <div className="flex items-center gap-2.5 truncate">
                            <span className="text-[10px] font-mono font-black text-white/60 w-5 text-center">{String(tIdx + 1).padStart(2, '0')}</span>
                            <img src={tr.albumCoverUrl || DEFAULT_COVER_FALLBACK} alt={tr.title} className="w-8 h-8 rounded-lg object-cover border border-white/20 shrink-0" />
                            <div className="truncate">
                              <p className="font-bold text-white truncate">{tr.title}</p>
                              <p className="text-[10px] text-white/70 truncate">{tr.artist}</p>
                            </div>
                          </div>
                          <button
                            onClick={() => handlePlayGroupTrack(pl, tr)}
                            className={`p-1.5 rounded-full transition-colors cursor-pointer shrink-0 text-white ${
                              isThisGroupTrackPlaying
                                ? 'bg-black scale-105'
                                : 'bg-white/20 hover:bg-white/30'
                            }`}
                            title={isThisGroupTrackPlaying ? '일시정지' : '이 곡 재생'}
                          >
                            {isThisGroupTrackPlaying ? (
                              <Pause className="w-3 h-3 fill-current" />
                            ) : (
                              <Play className="w-3 h-3 fill-current ml-0.5" />
                            )}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
