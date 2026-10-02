'use client';

import React from 'react';
import { X, Music, Play, Pause } from 'lucide-react';
import { DEFAULT_COVER_FALLBACK } from '@/lib/music/itunesAdapter';
import { Track } from '@/lib/music/types';

export interface PopularArtist {
  id: string;
  name: string;
  query: string;
  avatarUrl: string;
}

export interface ArtistHeaderModalProps {
  selectedArtist: PopularArtist | null;
  onClose: () => void;
  isLoadingArtistTracks: boolean;
  artistTracks: Track[];
  playingTrackIndex: number | null;
  isPlayingModalAudio: boolean;
  onPlayTrack: (idx: number) => void;
}

export function ArtistHeaderModal({
  selectedArtist,
  onClose,
  isLoadingArtistTracks,
  artistTracks,
  playingTrackIndex,
  isPlayingModalAudio,
  onPlayTrack,
}: ArtistHeaderModalProps) {
  if (!selectedArtist) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/35 backdrop-blur-md flex items-center justify-center p-3 sm:p-6 animate-fadeIn">
      <div className="relative w-full max-w-xl bg-white/20 backdrop-blur-2xl border border-white/35 rounded-3xl shadow-[0_25px_60px_0_rgba(0,0,0,0.4)] text-white overflow-hidden flex flex-col max-h-[85vh]">
        {/* 닫기 버튼 */}
        <button
          onClick={onClose}
          className="absolute top-3 right-3 sm:top-4 sm:right-4 p-1.5 sm:p-2 rounded-full bg-white/20 hover:bg-white/35 border border-white/30 transition-all z-20 cursor-pointer shadow-lg active:scale-95"
        >
          <X className="w-4 h-4 sm:w-5 sm:h-5 text-white" />
        </button>

        {/* 상단 아티스트 히어로 헤더 배너 */}
        <div className="relative p-4 sm:p-7 pb-3 sm:pb-4 bg-white/10 backdrop-blur-md flex items-center gap-3 sm:gap-5 border-b border-white/25 shrink-0">
          <div className="relative">
            <img
              src={selectedArtist.avatarUrl}
              alt={selectedArtist.name}
              className="w-14 h-14 sm:w-20 sm:h-20 rounded-full object-cover border-2 border-white/60 shadow-xl ring-4 ring-white/20 shrink-0"
              onError={(e) => {
                (e.target as HTMLImageElement).src = DEFAULT_COVER_FALLBACK;
              }}
            />
            <div className="absolute -bottom-1 -right-1 bg-black text-white p-1 rounded-full shadow-md">
              <Music className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
            </div>
          </div>

          <div className="flex-1 truncate pr-6 sm:pr-0">
            <h3 className="text-base sm:text-2xl font-black text-white tracking-tight break-keep truncate drop-shadow-md">
              {selectedArtist.name}
            </h3>
          </div>
        </div>

        {/* 플레이리스트 목록 구역 */}
        {isLoadingArtistTracks ? (
          <div className="py-12 sm:py-16 text-center text-xs font-bold text-white/80 break-keep animate-pulse flex flex-col items-center gap-3">
            <div className="w-7 h-7 sm:w-8 sm:h-8 border-3 border-white border-t-transparent rounded-full animate-spin" />
            <span>{selectedArtist.name} 아티스트 대표곡을 불러오는 중...</span>
          </div>
        ) : artistTracks.length === 0 ? (
          <div className="py-10 sm:py-12 text-center text-xs font-medium text-white/70 break-keep">
            음원 정보를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.
          </div>
        ) : (
          <div className="p-3 sm:p-5 space-y-2 sm:space-y-2.5 overflow-y-auto flex-1 min-h-0 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {artistTracks.map((track, idx) => {
              const isThisPlaying = playingTrackIndex === idx && isPlayingModalAudio;
              return (
                <div
                  key={track.id + idx}
                  onClick={() => onPlayTrack(idx)}
                  className={`group flex items-center justify-between p-2.5 sm:p-3.5 rounded-xl sm:rounded-2xl border transition-all cursor-pointer ${
                    isThisPlaying
                      ? 'bg-white/25 border-white shadow-lg scale-[1.01]'
                      : 'bg-white/10 border-white/20 hover:bg-white/25 hover:border-white/35'
                  }`}
                >
                  <div className="flex items-center gap-2.5 sm:gap-3.5 truncate">
                    <span className={`text-[11px] sm:text-xs font-mono font-black w-5 sm:w-6 text-center shrink-0 ${isThisPlaying ? 'text-white font-extrabold' : 'text-white/60 group-hover:text-white'}`}>
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                    <div className="relative w-10 h-10 sm:w-12 sm:h-12 rounded-lg sm:rounded-xl overflow-hidden border border-white/30 shrink-0 shadow-md">
                      <img
                        src={track.albumCoverUrl || selectedArtist.avatarUrl}
                        alt={track.title}
                        className="w-full h-full object-cover"
                        onError={(e) => {
                          (e.target as HTMLImageElement).src = selectedArtist.avatarUrl;
                        }}
                      />
                      {isThisPlaying && (
                        <div className="absolute inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center">
                          <div className="flex items-end gap-0.5 h-3.5 sm:h-4">
                            <div className="w-0.5 sm:w-1 bg-white animate-pulse h-full" />
                            <div className="w-0.5 sm:w-1 bg-white animate-pulse h-2 delay-75" />
                            <div className="w-0.5 sm:w-1 bg-white animate-pulse h-3 delay-150" />
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="truncate">
                      <p className={`text-xs sm:text-sm font-bold truncate drop-shadow-xs ${isThisPlaying ? 'text-white font-extrabold' : 'text-white group-hover:text-purple-200'}`}>
                        {track.title}
                      </p>
                      <p className="text-[10px] sm:text-[11px] text-white/70 truncate mt-0.5">
                        {track.artist}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center shrink-0 ml-2 sm:ml-3">
                    {/* 미리듣기 버튼 */}
                    <button
                      className={`p-2 sm:p-2.5 rounded-full text-xs font-bold transition-all shadow-md active:scale-95 ${
                        isThisPlaying
                          ? 'bg-black text-white shadow-black/40 scale-105 border border-white/40'
                          : 'bg-white/20 hover:bg-white/35 border border-white/30 text-white'
                      }`}
                    >
                      {isThisPlaying ? <Pause className="w-3 h-3 sm:w-3.5 sm:h-3.5 fill-current" /> : <Play className="w-3 h-3 sm:w-3.5 sm:h-3.5 fill-current ml-0.5" />}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
