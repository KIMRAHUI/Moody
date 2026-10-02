'use client';

import React, { useState, useEffect, useRef } from 'react';
import { Search, X, Play, Pause, FolderPlus, Sparkles, TrendingUp } from 'lucide-react';
import { Track } from '@/lib/music/types';
import { itunesMusicAdapter } from '@/lib/music/itunesAdapter';
import { isChosungQuery, getChosungSearchQueries } from '@/lib/music/chosungMatcher';

interface DraggableSearchModalProps {
  isOpen: boolean;
  onClose: () => void;
  onPriorityPlay: (track: Track) => void;
  onSaveToLibrary: (track: Track) => void;
  nowPlayingTrackId?: string | number | null;
  isNowPlaying?: boolean;
  onTogglePlayPause?: () => void;
}

const POPULAR_QUICK_TAGS = ['NewJeans', '방탄소년단', '아이유', 'DAY6', '에스파', '국악'];

export const DraggableSearchModal: React.FC<DraggableSearchModalProps> = ({
  isOpen,
  onClose,
  onPriorityPlay,
  onSaveToLibrary,
  nowPlayingTrackId = null,
  isNowPlaying = false,
  onTogglePlayPause,
}) => {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Track[]>([]);
  const [topChartTracks, setTopChartTracks] = useState<Track[]>([]);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [isLoadingTopChart, setIsLoadingTopChart] = useState(false);

  // Drag State
  const [position, setPosition] = useState({ x: 0, y: 0 });
  const isDragging = useRef(false);
  const dragStart = useRef({ x: 0, y: 0 });
  const modalRef = useRef<HTMLDivElement>(null);

  // 모달 열릴 때 최상위 인기 랭킹 차트 음원 선(先) 불러오기
  useEffect(() => {
    if (!isOpen) return;

    const loadTopChart = async () => {
      if (topChartTracks.length > 0) return;
      setIsLoadingTopChart(true);
      try {
        const chart = await itunesMusicAdapter.searchTracksByQuery('K-Pop 인기차트', 10);
        if (chart && chart.length > 0) {
          setTopChartTracks(chart);
        } else {
          const fallbackChart = await itunesMusicAdapter.searchTracksByQuery('NewJeans', 10);
          setTopChartTracks(fallbackChart);
        }
      } catch (err) {
        console.error('Top chart load error:', err);
      } finally {
        setIsLoadingTopChart(false);
      }
    };

    loadTopChart();
  }, [isOpen]);

  // 실시간 검색 함수
  const executeSearch = async (searchTerm: string) => {
    const trimmed = searchTerm.trim();
    if (!trimmed) {
      setResults([]);
      setSuggestions([]);
      setIsSearching(false);
      return;
    }

    setIsSearching(true);
    try {
      if (isChosungQuery(trimmed)) {
        const matched = getChosungSearchQueries(trimmed);
        setSuggestions(matched);
      } else {
        setSuggestions([]);
      }

      const tracks = await itunesMusicAdapter.searchTracksByQuery(trimmed, 10);
      setResults(tracks);
    } catch (err) {
      console.error('Real-time search error:', err);
    } finally {
      setIsSearching(false);
    }
  };

  // 입력창 입력 시 실시간 디바운스(150ms) 자동 검색 실행
  useEffect(() => {
    if (!isOpen) return;
    const timer = setTimeout(() => {
      executeSearch(query);
    }, 150);

    return () => clearTimeout(timer);
  }, [query, isOpen]);

  const handlePointerDown = (e: React.PointerEvent) => {
    isDragging.current = true;
    dragStart.current = {
      x: e.clientX - position.x,
      y: e.clientY - position.y,
    };
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!isDragging.current) return;
    const newX = e.clientX - dragStart.current.x;
    const newY = e.clientY - dragStart.current.y;
    setPosition({ x: newX, y: newY });
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    isDragging.current = false;
    try {
      (e.target as HTMLElement).releasePointerCapture(e.pointerId);
    } catch {}
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    executeSearch(query);
  };

  const handleSelectTag = (tag: string) => {
    setQuery(tag);
    executeSearch(tag);
  };

  const handleClearQuery = () => {
    setQuery('');
    setResults([]);
    setSuggestions([]);
  };

  if (!isOpen) return null;

  // 현재 표시할 음원 목록 (검색어가 없으면 인기 랭킹 차트 음원, 검색어가 있으면 검색 결과)
  const displayTracks = query.trim() !== '' ? results : topChartTracks;
  const isShowTopChart = query.trim() === '';

  return (
    <div
      ref={modalRef}
      style={{
        transform: `translate(${position.x}px, ${position.y}px)`,
      }}
      className="fixed z-[100] inset-x-2 bottom-20 sm:bottom-24 sm:right-10 sm:left-auto w-[calc(100vw-16px)] sm:w-full max-w-md h-[72vh] sm:h-[500px] bg-white/20 backdrop-blur-2xl border border-white/40 rounded-3xl p-3.5 sm:p-4 shadow-[0_25px_60px_0_rgba(0,0,0,0.5)] text-white select-none flex flex-col justify-between transition-transform duration-75"
    >
      {/* 1. Drag Handle & Top Header */}
      <div
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        className="flex items-center justify-between pb-3 border-b border-white/20 cursor-grab active:cursor-grabbing shrink-0"
      >
        <div className="flex items-center gap-2">
          <Search className="w-4 h-4 text-white/80" />
          <span className="text-xs font-black tracking-wide text-white">음원 검색</span>
        </div>
        <button
          onClick={onClose}
          className="p-1.5 rounded-xl bg-white/20 hover:bg-white/35 text-white transition-colors cursor-pointer border border-white/30"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* 2. Search Input Form */}
      <form onSubmit={handleFormSubmit} className="flex gap-2 my-3 shrink-0">
        <div className="relative flex-1">
          <Search className="w-4 h-4 absolute left-3 top-3 text-white/70" />
          <input
            type="text"
            placeholder="곡명, 가수, 초성 입력 (예: 뉴진스, ㄴ)"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="w-full text-xs pl-9 pr-8 py-2.5 rounded-2xl bg-white/20 border border-white/30 text-white placeholder-white/70 focus:border-white outline-none font-bold shadow-inner"
          />
          {query.length > 0 && (
            <button
              type="button"
              onClick={handleClearQuery}
              className="absolute right-2.5 top-2.5 p-0.5 rounded-full bg-white/20 hover:bg-white/40 text-white/90 transition-colors cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
        <button
          type="submit"
          className="min-w-[70px] flex items-center justify-center bg-white/20 hover:bg-white/35 text-white text-xs font-black px-3.5 py-2.5 rounded-2xl border border-white/30 transition-all shadow cursor-pointer shrink-0"
        >
          {isSearching ? (
            <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
          ) : (
            '검색'
          )}
        </button>
      </form>

      {/* 3. 고정 높이 칩 영역 (높이 흔들림 / 덜컹거림 완벽 방지) */}
      <div className="h-8 flex items-center mb-2 shrink-0 overflow-x-auto [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {suggestions.length > 0 ? (
          <div className="flex items-center gap-1.5">
            <span className="text-[10px] font-bold text-white/75 shrink-0 flex items-center gap-1">
              <Sparkles className="w-3 h-3 text-white" />
              초성 추천:
            </span>
            {suggestions.map((sug) => (
              <button
                key={sug}
                type="button"
                onClick={() => handleSelectTag(sug)}
                className="px-2.5 py-1 rounded-full text-[11px] font-extrabold bg-white/30 hover:bg-white/45 text-white border border-white/40 transition-all shrink-0 cursor-pointer shadow-sm active:scale-95"
              >
                {sug}
              </button>
            ))}
          </div>
        ) : (
          <div className="flex items-center gap-1.5">
            <span className="text-[10px] font-bold text-white/75 shrink-0">인기 추천:</span>
            {POPULAR_QUICK_TAGS.map((tag) => (
              <button
                key={tag}
                type="button"
                onClick={() => handleSelectTag(tag)}
                className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-white/15 hover:bg-white/30 text-white/90 hover:text-white border border-white/25 transition-all shrink-0 cursor-pointer active:scale-95"
              >
                #{tag}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* 4. 음원 리스트 헤더 (인기 랭킹 차트 표기) */}
      <div className="flex items-center justify-between pb-2 text-[11px] font-black text-white/80 shrink-0 border-b border-white/10 mb-2">
        {isShowTopChart ? (
          <span className="flex items-center gap-1 text-white">
            <TrendingUp className="w-3.5 h-3.5 text-white" />
            실시간 음원 랭킹 TOP 10
          </span>
        ) : (
          <span>검색 결과 ({displayTracks.length}건)</span>
        )}
        {isShowTopChart && <span className="text-[10px] font-normal text-white/60">인기순</span>}
      </div>

      {/* 5. 고정 스크롤 영역 (Results / Top Chart List) */}
      <div className="flex-1 overflow-y-auto space-y-2 pr-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {(isSearching || isLoadingTopChart) && displayTracks.length === 0 && (
          <div className="flex flex-col items-center justify-center py-10 gap-2">
            <div className="w-6 h-6 border-2 border-white border-t-transparent rounded-full animate-spin" />
            <span className="text-xs text-white/80 font-bold">음원 목록을 불러오는 중...</span>
          </div>
        )}

        {displayTracks.length === 0 && !isSearching && !isLoadingTopChart && (
          <p className="text-xs text-white/80 font-medium text-center py-10">
            검색 결과가 없습니다. 다른 키워드로 검색해 보세요.
          </p>
        )}

        {displayTracks.map((tr, idx) => (
          <div
            key={tr.id + idx}
            className="flex items-center justify-between p-2.5 rounded-2xl bg-white/15 hover:bg-white/25 border border-white/30 transition-all group"
          >
            {/* Song Title & Artist Info */}
            <div
              onClick={() => onPriorityPlay(tr)}
              className="flex items-center gap-3 truncate flex-1 min-w-0 cursor-pointer"
            >
              {isShowTopChart ? (
                <span className="text-xs font-black w-5 text-center shrink-0 text-white/90">
                  {idx + 1}
                </span>
              ) : null}

              <img
                src={tr.albumCoverUrl || 'https://via.placeholder.com/40'}
                alt={tr.title}
                className="w-10 h-10 rounded-xl object-cover border border-white/30 shrink-0 shadow"
              />
              <div className="truncate min-w-0">
                <h4 className="text-xs font-bold text-white group-hover:text-white/80 truncate">
                  {tr.title}
                </h4>
                <p className="text-[11px] text-white/80 truncate mt-0.5">{tr.artist}</p>
              </div>
            </div>

            {/* Actions: Save to Library + Priority Play */}
            <div className="flex items-center gap-1.5 shrink-0 ml-2">
              <button
                onClick={() => onSaveToLibrary(tr)}
                className="p-2 bg-white/20 hover:bg-white/35 text-white rounded-full border border-white/30 text-xs font-bold flex items-center gap-1 active:scale-95 transition-all cursor-pointer"
                title="보관함 저장"
              >
                <FolderPlus className="w-3.5 h-3.5" />
              </button>

              <button
                onClick={() => {
                  if (nowPlayingTrackId === tr.id) {
                    onTogglePlayPause?.();
                  } else {
                    onPriorityPlay(tr);
                  }
                }}
                className={`p-2 rounded-full border text-xs font-bold flex items-center gap-1 active:scale-95 transition-all shadow cursor-pointer ${
                  nowPlayingTrackId === tr.id && isNowPlaying
                    ? 'bg-black text-white border-white/40 scale-105'
                    : 'bg-white/20 hover:bg-white/35 text-white border-white/30'
                }`}
                title={nowPlayingTrackId === tr.id && isNowPlaying ? '일시정지' : '우선 재생'}
              >
                {nowPlayingTrackId === tr.id && isNowPlaying ? (
                  <Pause className="w-3.5 h-3.5 fill-current" />
                ) : (
                  <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                )}
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

export default DraggableSearchModal;
