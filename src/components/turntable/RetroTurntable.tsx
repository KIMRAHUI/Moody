'use client';

import React, { useState, useEffect, useRef, forwardRef, useImperativeHandle } from 'react';
import {
  Play,
  Pause,
  SkipForward,
  SkipBack,
  Camera,
  Sparkles,
  Smile,
  Frown,
  Flame,
  Meh,
  Zap,
  ShieldAlert,
  Shuffle,
  Repeat,
  Repeat1,
  ListMusic,
  FolderPlus,
  RotateCw,
} from 'lucide-react';
import { EmotionLabel, Track } from '@/lib/music/types';
import { ViewfinderModal } from '../cam/ViewfinderModal';
import { itunesMusicAdapter, DEFAULT_COVER_FALLBACK } from '@/lib/music/itunesAdapter';
import { useWebcamEmotion, type EmotionEngine } from '@/lib/cv/useWebcamEmotion';

// 표정 분석 엔진 선택(기본 로컬 / TypeSafe Jev 실험)과 Jev 동의 여부를 기억하는 키.
// 브라우저 저장소는 막혀 있을 수 있으므로(사파리 개인정보 모드 등) 항상 try/catch로 감싼다.
const ENGINE_STORAGE_KEY = 'mood.emotionEngine';
const JEV_CONSENT_STORAGE_KEY = 'mood.jevConsent';
function readStorage(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}
function writeStorage(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    /* 저장 실패는 무시(이번 세션 동안만 유지) */
  }
}

const EMOTION_CONFIG: Record<
  EmotionLabel,
  { label: string; icon: React.ReactNode; labelBg: string }
> = {
  neutral: { label: '차분함', icon: <Meh className="w-4 h-4" />, labelBg: '#333333' },
  happy: { label: '행복함', icon: <Smile className="w-4 h-4" />, labelBg: '#000000' },
  sad: { label: '슬픔', icon: <Frown className="w-4 h-4" />, labelBg: '#3B82F6' },
  angry: { label: '분노', icon: <Flame className="w-4 h-4" />, labelBg: '#EF4444' },
  surprise: { label: '놀람', icon: <Zap className="w-4 h-4" />, labelBg: '#A855F7' },
  fear: { label: '두려움', icon: <ShieldAlert className="w-4 h-4" />, labelBg: '#6366F1' },
  disgust: { label: '멜로우', icon: <Frown className="w-4 h-4" />, labelBg: '#14B8A6' },
};

// 감지된 감정을 케이팝/유저 선호 검색어에 자연스럽게 섞어 넣기 위한 무드별 보조 검색어.
// (itunesAdapter의 범용 EMOTION_KEYWORD_MAP과는 별개로, 이 프로젝트의 기본 취향인
// 케이팝/유저 지정 아티스트 검색어와 함께 조합했을 때 자연스러운 영어 톤 키워드로 구성)
const MOOD_SEARCH_KEYWORD: Record<EmotionLabel, string> = {
  happy: 'dance upbeat',
  sad: 'ballad emotional',
  angry: 'hip hop powerful',
  neutral: 'lofi chill',
  surprise: 'EDM energetic',
  fear: 'ballad soothing',
  disgust: 'indie alternative',
};

// K-Pop 보장 고품질 프리셋 트랙 (Apple Music 검증 고해상도 커버 적용)
const KPOP_FALLBACK_TRACKS: Track[] = [
  {
    id: 'kpop-1',
    title: 'Ditto',
    artist: 'NewJeans (뉴진스)',
    albumCoverUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Music112/v4/f6/29/42/f629426e-92fe-535c-cbe4-76e70850819b/196922287107_Cover.jpg/600x600bb.jpg',
    previewUrl: 'https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview211/v4/85/72/66/8572665a-d35f-ce5d-43c5-9ae4b69b4b46/mzaf_2317272666428796662.plus.aac.p.m4a',
  },
  {
    id: 'kpop-2',
    title: 'Lilac',
    artist: '아이유 (IU)',
    albumCoverUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Music125/v4/35/9f/83/359f83b3-1423-3153-1641-98e948b7fc65/cover_-_EDAM_5_LILAC.jpg/600x600bb.jpg',
    previewUrl: 'https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview221/v4/be/62/d2/be62d240-fe27-0514-9e20-b29645cc3dcb/mzaf_8930037822844249227.plus.aac.p.m4a',
  },
  {
    id: 'kpop-3',
    title: '한 페이지가 될 수 있게',
    artist: 'DAY6 (데이식스)',
    albumCoverUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Music126/v4/7c/51/b4/7c51b4a5-a049-ed9c-126f-2eac310060d1/738676857337_Cover.jpg/600x600bb.jpg',
    previewUrl: 'https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview221/v4/d3/0a/16/d30a1693-6cfc-004d-7415-3a8a9ed0ef1d/mzaf_2368053571738456111.plus.aac.p.m4a',
  },
  {
    id: 'kpop-4',
    title: 'Supernova',
    artist: 'aespa (에스파)',
    albumCoverUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/50/7e/e0/507ee09f-ccfd-1e3c-af90-ca5e92b1221b/00888735949869_Cover.jpg/600x600bb.jpg',
    previewUrl: 'https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview211/v4/f6/cc/58/f6cc5863-c60a-caac-e7f8-bd66b414a917/mzaf_8631809138360097160.plus.aac.p.m4a',
  },
  {
    id: 'kpop-5',
    title: 'Love Lee',
    artist: 'AKMU (악뮤)',
    albumCoverUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Music116/v4/7f/ca/13/7fca1315-9134-7937-b159-367bbed08dfa/AKMU_LoveLee_Cover_4000x4000.jpg/600x600bb.jpg',
    previewUrl: 'https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview211/v4/75/42/8e/75428efd-bf7c-922a-253a-dcc9f812eddc/mzaf_9614853286254962096.plus.aac.p.m4a',
  },
  {
    id: 'kpop-6',
    title: '주저하는 연인들을 위해',
    artist: '잔나비 (Jannabi)',
    albumCoverUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Music125/v4/fc/a9/b2/fca9b2d4-b1ed-92e8-2e5f-1838d77cbce7/cover-_NEW.jpg/600x600bb.jpg',
    previewUrl: 'https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview221/v4/b1/a4/0a/b1a40a3e-65ca-f51b-3bb9-12145d970895/mzaf_509885747699732949.plus.aac.p.m4a',
  },
];

export interface NowPlayingMeta {
  sourceName: string;
  isEmotion: boolean;
  emotionLabel?: EmotionLabel;
}

interface RetroTurntableProps {
  currentUser?: any;
  onOpenSearch?: () => void;
  onSaveTrackToLibrary?: (track: Track) => void;
  priorityTrack?: Track | null;
  previewTrack?: Track | null;
  onNowPlayingChange?: (track: Track | null, isPlaying: boolean, meta?: NowPlayingMeta) => void;
}

export interface RetroTurntableHandle {
  togglePlay: () => void;
  pause: () => void;
  nextTrack: () => void;
  openViewfinder: () => void;
  playCustomTrack: (track: Track, sourceName?: string) => void;
  playCustomPlaylist: (playlistTracks: Track[], initialIndex?: number, sourceName?: string) => void;
}

export const RetroTurntable = forwardRef<RetroTurntableHandle, RetroTurntableProps>(({
  currentUser,
  onSaveTrackToLibrary,
  priorityTrack,
  previewTrack,
  onNowPlayingChange,
}, ref) => {
  const [currentEmotion, setCurrentEmotion] = useState<EmotionLabel>('neutral');
  const [tracks, setTracks] = useState<Track[]>([]);
  const [currentTrackIndex, setCurrentTrackIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [volume, setVolume] = useState(0.8);
  const [isMuted, setIsMuted] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(30);
  const [llmComment, setLlmComment] = useState<string>('오늘의 감정에 어울리는 따뜻한 선율을 준비하고 있어요');
  const [songCycleCount, setSongCycleCount] = useState(1);
  const [isViewfinderOpen, setIsViewfinderOpen] = useState(false);
  const [isLoadingTracks, setIsLoadingTracks] = useState(false);
  const [isShuffle, setIsShuffle] = useState(false);
  // 반복 재생 모드: 'all' = 플레이리스트 전체 반복(기본값, 기존 자동 순환 동작과 동일),
  // 'one' = 지금 재생 중인 곡만 무한 반복, 'off' = 마지막 곡까지 다 들으면 정지.
  const [repeatMode, setRepeatMode] = useState<'off' | 'all' | 'one'>('all');

  const audioRef = useRef<HTMLAudioElement | null>(null);

  // 웹캠 Edge AI 커스텀 훅 연결.
  // 표정이 바뀔 때마다(프레임 단위로) 바로바로 추천을 갈아치우면 플레이리스트가
  // 너무 산만하게 바뀌므로, 실시간 감지 결과(webcamEmotionResult)는 계속 받아두기만
  // 하고, 실제 추천 갱신은 "한 번 기분 적용 → 3곡 재생 후 재탐지" 주기로만 트리거한다.
  // (그래서 onEmotionDetected 콜백은 연결하지 않는다 — 감지 결과는 매 프레임 currentResult로
  // 계속 갱신되며, 아래 곡 종료 카운터에서 필요할 때 그 값을 그대로 읽어 쓴다.)
  // 표정 분석 엔진: 기본값은 로컬 ONNX. 동의한 사용자가 JEV를 고른 경우에만 'jev'를 복원한다.
  const [emotionEngine, setEmotionEngine] = useState<EmotionEngine>('local');
  const [jevConsentGiven, setJevConsentGiven] = useState(false);
  useEffect(() => {
    const consent = readStorage(JEV_CONSENT_STORAGE_KEY) === 'yes';
    setJevConsentGiven(consent);
    if (consent && readStorage(ENGINE_STORAGE_KEY) === 'jev') {
      setEmotionEngine('jev');
    }
  }, []);
  const handleChangeEngine = (next: EmotionEngine) => {
    setEmotionEngine(next);
    writeStorage(ENGINE_STORAGE_KEY, next);
  };
  const handleJevConsent = () => {
    setJevConsentGiven(true);
    writeStorage(JEV_CONSENT_STORAGE_KEY, 'yes');
  };

  const {
    videoRef: webcamVideoRef,
    isWebcamActive,
    permissionError: webcamPermissionError,
    currentResult: webcamEmotionResult,
    startWebcam,
    stopWebcam,
    facingMode,
    toggleFacingMode,
    stream: webcamStream,
    isModelActive: isEmotionModelActive,
    modelLoadError: emotionModelLoadError,
    retryLoadModel: retryLoadEmotionModel,
    activeEngine: activeEmotionEngine,
    lastJevLatencyMs,
    jevAvailable,
    framingHint,
  } = useWebcamEmotion({
    autoSwitchEmotion: false,
    // 서버에 Jev 키가 없으면 훅이 저장된 선택과 무관하게 로컬로 동작한다(jevAvailable === false).
    engine: emotionEngine,
  });

  // 마지막으로 기분을 적용(수동 적용 또는 자동 재탐지)한 뒤 자연 재생으로 끝난 곡 수.
  // 이 값이 REDETECT_AFTER_SONGS에 도달하면, 웹캠이 켜져 있을 때만 그 시점의
  // 실시간 감지 표정으로 플레이리스트를 자동으로 다시 추천한다.
  const songsSincePlaylistRefreshRef = useRef(0);
  const REDETECT_AFTER_SONGS = 3;

  // 음원 검색에서 우선 재생한 곡(previewTrack)이 있으면 그 곡을 최우선으로 재생하되,
  // 추천 플레이리스트 목록(tracks)에는 절대 추가하지 않는다.
  const [overridePlayTrack, setOverridePlayTrack] = useState<Track | null>(null);
  const currentTrack = overridePlayTrack || tracks[currentTrackIndex] || null;

  // 유저 키워드 및 ID 변경 추적용 Ref
  const userKeywords: string[] =
    currentUser?.music_keywords ||
    currentUser?.preferred_keywords ||
    currentUser?.keywords ||
    [];
  const userKey = `${currentUser?.id || 'guest'}_${userKeywords.join('-')}`;
  const loadedUserKeyRef = useRef<string | null>(null);

  // 우선권 재생 트랙(그룹 룸/탐색/보관함에서 명시적으로 선택한 곡) 추적용 Ref.
  // 아래 fetchMoodData가 마운트 시 자동으로 감정 기반 추천곡을 불러오는데,
  // 이 요청이 늦게 끝나면 방금 선택해 재생 중이던 곡을 되돌려버리는 문제가 있었음.
  // 이 Ref로 "아직 소비되지 않은 우선권 트랙"을 표시해 두었다가,
  // 다음 fetchMoodData 결과에 병합해 재생 중이던 곡이 끊기지 않게 한다.
  const priorityTrackIdRef = useRef<string | null>(null);

  // 우선권 재생 트랙 처리 (그룹 룸/보관함/둘러보기에서 "재생하기" 클릭 시)
  useEffect(() => {
    if (priorityTrack) {
      priorityTrackIdRef.current = priorityTrack.id;
      setTracks((prev) => [priorityTrack, ...prev.filter((t) => t.id !== priorityTrack.id)]);
      setCurrentTrackIndex(0);
      setIsPlaying(true);
    }
  }, [priorityTrack]);

  // 음원 검색 모달에서 "우선 재생"한 곡 처리. 추천 플레이리스트 목록은 건드리지 않고
  // 상단 플레이어에서만 즉시 재생한다.
  useEffect(() => {
    if (previewTrack) {
      setOverridePlayTrack(previewTrack);
      setIsPlaying(true);
    }
  }, [previewTrack]);

  const handleRefreshPlaylist = () => {
    setOverridePlayTrack(null);
    setCustomSourceInfo(null);
    fetchMoodData(currentEmotion, true);
  };

  const fetchMoodData = async (emotion: EmotionLabel, forceRefresh: boolean = false) => {
    setIsLoadingTracks(true);

    try {
      let fetchedTracks: Track[] = [];

      // 뮤지컬 / 디즈니 OST 취향 유저 여부 체크
      const isMusicalUser = userKeywords.some((k: string) => {
        const l = k.toLowerCase();
        return l.includes('뮤지컬') || l.includes('디즈니') || l.includes('ost');
      });

      const DYNAMIC_EMOTION_POOLS: Record<EmotionLabel, string[]> = {
        happy: ['NewJeans', 'AKMU', '아이유', '에스파', 'IVE', 'LE SSERAFIM', 'TWICE', 'SEVENTEEN'],
        sad: ['성시경', '폴킴', '박효신', '태연', 'DAY6', '이창섭', '임창정', '김광석'],
        angry: ['윤도현', '국카스텐', '자우림', 'SEVENTEEN', 'BLACKPINK', 'DAY6', 'FTISLAND'],
        neutral: ['잔나비', '데이식스', '이무진', '검정치마', 'Zion.T', '10cm', '어쿠스틱 콜라보'],
        surprise: ['NMIXX', 'LE SSERAFIM', 'RIIZE', '에스파', 'STAYC', 'NewJeans'],
        fear: ['클래식', '조수미', '김광석', '영화 OST'],
        disgust: ['잔나비', '검정치마', '10cm', '어쿠스틱 콜라보'],
      };

      const basePool = DYNAMIC_EMOTION_POOLS[emotion] || DYNAMIC_EMOTION_POOLS.neutral;
      const shuffledPool = [...basePool].sort(() => Math.random() - 0.5);
      let selectedQueries: string[] = [];

      if (isMusicalUser) {
        const musicalPool = ['뮤지컬 영웅', '지킬앤하이드', '디즈니 OST', '위키드 뮤지컬', '오페라의 유령', '뮤지컬 빨래', '킹키부츠'];
        const shuffledMusical = [...musicalPool].sort(() => Math.random() - 0.5);
        selectedQueries = [shuffledMusical[0], ...shuffledPool.slice(0, 5)];
      } else {
        const firstUserKw = userKeywords[0];
        if (firstUserKw && !firstUserKw.includes('어쿠스틱') && !firstUserKw.includes('발라드')) {
          selectedQueries = [firstUserKw, ...shuffledPool.slice(0, 5)];
        } else {
          selectedQueries = shuffledPool.slice(0, 6);
        }
      }

      // 각 아티스트/키워드당 2곡씩 검색 후, 동일 아티스트의 곡은 최대 1곡까지만 허용하여 100% 다른 가수들로 구성
      const trackPromises = selectedQueries.map((q) => itunesMusicAdapter.searchTracksByQuery(q, 2));
      const trackResults = await Promise.all(trackPromises);

      const artistCountMap = new Map<string, number>();
      const mergedMap = new Map<string, Track>();

      trackResults.flat().forEach((tr) => {
        if (tr && tr.id && tr.artist) {
          const count = artistCountMap.get(tr.artist) || 0;
          if (count < 1 && !mergedMap.has(tr.id)) {
            artistCountMap.set(tr.artist, count + 1);
            mergedMap.set(tr.id, tr);
          }
        }
      });

      fetchedTracks = Array.from(mergedMap.values());

      // 매번 조합이 다르게 무작위 셔플
      if (fetchedTracks.length > 1) {
        fetchedTracks.sort(() => Math.random() - 0.5);
      }

      // 결과가 적으면 감정별 기본 검색어로 보충
      if (fetchedTracks.length < 3) {
        const emotionTracks = await itunesMusicAdapter.searchTracksByEmotion(emotion, 6);
        (emotionTracks || []).forEach((tr) => {
          if (tr && tr.id && !mergedMap.has(tr.id)) {
            mergedMap.set(tr.id, tr);
          }
        });
        fetchedTracks = Array.from(mergedMap.values()).sort(() => Math.random() - 0.5);
      }

      // 최종 대체
      if (!fetchedTracks || fetchedTracks.length === 0) {
        fetchedTracks = KPOP_FALLBACK_TRACKS;
      }

      applyFetchedTracks(fetchedTracks.slice(0, 6));

      if (forceRefresh) {
        setLlmComment('마음에 드는 다른 음악들로 새로 선곡한 추천 플레이리스트예요');
      } else {
        try {
          const commentRes = await fetch('/api/generate-comment', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ emotion, nickname: currentUser?.nickname }),
          });
          const commentData = await commentRes.json();

          if (commentData.comment) {
            setLlmComment(commentData.comment);
          } else {
            setLlmComment('선호하시는 취향과 감성에 딱 맞는 신나는 선율을 선곡했어요');
          }
        } catch {
          setLlmComment('선호하시는 취향과 감성에 딱 맞는 신나는 선율을 선곡했어요');
        }
      }
    } catch (err) {
      console.error('Mood data fetch error:', err);
      applyFetchedTracks(KPOP_FALLBACK_TRACKS);
    } finally {
      setIsLoadingTracks(false);
    }
  };

  // fetchMoodData 결과를 트랙 목록에 반영하되, 아직 소비되지 않은 우선권 트랙이
  // 있다면(=방금 그룹 룸/탐색/보관함에서 재생을 눌러 넘어온 직후) 그 곡을 맨 앞에
  // 유지해 재생이 갑자기 다른 곡으로 바뀌지 않도록 한다. 우선권은 한 번만 지켜주고
  // 이후(감정이 실제로 바뀌어 재조회될 때 등)에는 정상적으로 새 추천곡으로 교체한다.
  const applyFetchedTracks = (fetchedTracks: Track[]) => {
    const priorityId = priorityTrackIdRef.current;
    if (priorityId) {
      priorityTrackIdRef.current = null;
      setTracks((prev) => {
        const priorityInPrev = prev.find((t) => t.id === priorityId);
        if (!priorityInPrev) return fetchedTracks;
        return [priorityInPrev, ...fetchedTracks.filter((t) => t.id !== priorityId)];
      });
      setCurrentTrackIndex(0);
      return;
    }
    setTracks(fetchedTracks);
    setCurrentTrackIndex(0);
  };

  useEffect(() => {
    const currentFetchKey = `${userKey}_${currentEmotion}`;
    if (loadedUserKeyRef.current !== currentFetchKey) {
      loadedUserKeyRef.current = currentFetchKey;
      fetchMoodData(currentEmotion);
    }
  }, [userKey, currentEmotion]);

  useEffect(() => {
    if (audioRef.current && currentTrack) {
      audioRef.current.src = currentTrack.previewUrl;
      audioRef.current.volume = isMuted ? 0 : volume;
      if (isPlaying) {
        audioRef.current.play().catch((e) => console.warn('Autoplay handled:', e));
      }
    }
  }, [currentTrackIndex, tracks, overridePlayTrack]);

  const handleToggleShuffle = () => {
    setIsShuffle(!isShuffle);
    if (!isShuffle) {
      const shuffled = [...tracks].sort(() => Math.random() - 0.5);
      setTracks(shuffled);
      setCurrentTrackIndex(0);
    }
  };

  // 반복 모드를 전체 반복 → 한곡 반복 → 반복 없음 순으로 순환 전환한다.
  const handleToggleRepeat = () => {
    setRepeatMode((prev) => (prev === 'all' ? 'one' : prev === 'one' ? 'off' : 'all'));
  };

  const togglePlay = () => {
    if (!audioRef.current) return;
    if (isPlaying) {
      audioRef.current.pause();
      setIsPlaying(false);
    } else {
      audioRef.current.play().then(() => setIsPlaying(true)).catch(console.error);
    }
  };

  const pause = () => {
    if (audioRef.current) {
      audioRef.current.pause();
    }
    setIsPlaying(false);
  };

  const [customSourceInfo, setCustomSourceInfo] = useState<{ sourceName: string; isEmotion: boolean } | null>(null);

  const playCustomTrack = (track: Track, sourceName = '플레이리스트') => {
    setOverridePlayTrack(track);
    setCustomSourceInfo({ sourceName, isEmotion: false });
    setIsPlaying(true);
    if (audioRef.current) {
      audioRef.current.src = track.previewUrl;
      audioRef.current.play().catch((e) => console.warn('Custom track play error:', e));
    }
  };

  const playCustomPlaylist = (playlistTracks: Track[], initialIndex = 0, sourceName = '플레이리스트') => {
    if (!playlistTracks || playlistTracks.length === 0) return;
    setOverridePlayTrack(null);
    setTracks(playlistTracks);
    setCurrentTrackIndex(initialIndex);
    setCustomSourceInfo({ sourceName, isEmotion: false });
    setIsPlaying(true);
    if (audioRef.current) {
      const targetTrack = playlistTracks[initialIndex];
      if (targetTrack) {
        audioRef.current.src = targetTrack.previewUrl;
        audioRef.current.play().catch((e) => console.warn('Custom playlist play error:', e));
      }
    }
  };

  // 바깥(음원 검색 모달 및 글로벌 미니 플레이어)에서 재생 제어
  useImperativeHandle(ref, () => ({
    togglePlay,
    pause,
    nextTrack: handleNextTrack,
    openViewfinder: () => {
      setCustomSourceInfo(null);
      setIsViewfinderOpen(true);
    },
    playCustomTrack,
    playCustomPlaylist,
  }));

const EMOTION_KOREAN_LABELS: Record<EmotionLabel, string> = {
  happy: '행복함',
  sad: '슬픔',
  angry: '분노',
  neutral: '차분함',
  surprise: '놀람',
  fear: '두려움',
  disgust: '멜로우',
};

  // 지금 재생 중인 곡, 재생 여부, 메타데이터를 바깥으로 공유한다.
  useEffect(() => {
    onNowPlayingChange?.(currentTrack, isPlaying, {
      sourceName: customSourceInfo ? customSourceInfo.sourceName : (EMOTION_KOREAN_LABELS[currentEmotion] || currentEmotion),
      isEmotion: !customSourceInfo,
      emotionLabel: currentEmotion,
    });
  }, [currentTrack?.id, isPlaying, currentEmotion, customSourceInfo]);

  const handleTimeUpdate = () => {
    if (audioRef.current) {
      setCurrentTime(audioRef.current.currentTime);
      setDuration(audioRef.current.duration || 30);
    }
  };

  // 자연스럽게 한 곡이 끝나고 다음 곡으로 넘어갈 때마다 호출.
  // 웹캠이 켜져 있을 때만 카운트하고, REDETECT_AFTER_SONGS(3곡)에 도달하면
  // 그 순간의 실시간 감지 표정으로 플레이리스트를 자동으로 다시 추천한다.
  // (표정이 바뀔 때마다 바로 반응하지 않고, 3곡을 다 들은 시점에만 재탐지한다.)
  const checkAutoRedetect = () => {
    if (!isWebcamActive) return;
    songsSincePlaylistRefreshRef.current += 1;
    if (songsSincePlaylistRefreshRef.current >= REDETECT_AFTER_SONGS) {
      songsSincePlaylistRefreshRef.current = 0;
      const detected = webcamEmotionResult?.dominantEmotion;
      if (detected) {
        setCurrentEmotion(detected);
        fetchMoodData(detected);
      }
    }
  };

  const handleTrackEnded = () => {
    if (overridePlayTrack) {
      // 검색으로 미리 재생하던 곡이 끝나면, 추천 플레이리스트 맨 앞 곡으로 자연스럽게 이어준다.
      setOverridePlayTrack(null);
      setCurrentTrackIndex(0);
      return;
    }
    // 한곡 반복: 지금 곡을 처음부터 다시 재생한다. (같은 곡 반복이므로 재탐지 카운트에는 넣지 않는다)
    if (repeatMode === 'one') {
      if (audioRef.current) {
        audioRef.current.currentTime = 0;
        audioRef.current.play().catch((e) => console.warn('Repeat-one replay handled:', e));
      }
      return;
    }
    if (currentTrackIndex < tracks.length - 1) {
      setCurrentTrackIndex((prev) => prev + 1);
      checkAutoRedetect();
    } else if (repeatMode === 'all') {
      // 전체 반복: 마지막 곡 다음엔 다시 처음 곡으로 돌아간다.
      setCurrentTrackIndex(0);
      setSongCycleCount((prev) => prev + 1);
      checkAutoRedetect();
    } else {
      // 반복 없음: 마지막 곡까지 다 들었으면 정지한다.
      setIsPlaying(false);
    }
  };

  const handleNextTrack = () => {
    setOverridePlayTrack(null);
    if (tracks.length === 0) return;
    setCurrentTrackIndex((prev) => (prev + 1) % tracks.length);
    setIsPlaying(true);
  };

  const handlePrevTrack = () => {
    setOverridePlayTrack(null);
    if (tracks.length === 0) return;
    setCurrentTrackIndex((prev) => (prev - 1 + tracks.length) % tracks.length);
    setIsPlaying(true);
  };

  const handleCameraButtonClick = () => {
    if (!isWebcamActive) {
      startWebcam();
      setIsViewfinderOpen(true);
    } else {
      const detected = webcamEmotionResult?.dominantEmotion || currentEmotion;
      setCurrentEmotion(detected);
      fetchMoodData(detected);
      setIsPlaying(true);
      setIsViewfinderOpen(true);
      songsSincePlaylistRefreshRef.current = 0;
    }
  };

  return (
    <div className="relative w-full max-w-4xl mx-auto p-4 sm:p-6 text-white font-sans space-y-4">
      {/* Background Video Element for continuous Edge AI emotion tracking */}
      <video
        ref={webcamVideoRef}
        autoPlay
        playsInline
        muted
        className="fixed top-0 left-0 w-1 h-1 opacity-0 pointer-events-none -z-50"
      />

      <audio
        ref={audioRef}
        onTimeUpdate={handleTimeUpdate}
        onEnded={handleTrackEnded}
      />

      {/* 1. 상단 컨트롤 바 */}
      <div className="flex items-center justify-between gap-2 sm:gap-4 pb-3 border-b border-white/20 select-none">
        <div className="flex items-center gap-1.5 sm:gap-3 flex-wrap min-w-0">
          <div className="flex items-center gap-1.5 sm:gap-2 bg-black/40 backdrop-blur-md px-2.5 py-1.5 sm:px-3.5 sm:py-1.5 rounded-full border border-white/30 text-xs font-black text-white shrink-0">
            {EMOTION_CONFIG[currentEmotion].icon}
            <span className="hidden sm:inline">{EMOTION_CONFIG[currentEmotion].label} 감지</span>
            <span className="inline sm:hidden">{EMOTION_CONFIG[currentEmotion].label}</span>
          </div>

          {isWebcamActive && (
            <div className="flex items-center gap-1.5 bg-red-500/20 text-red-200 px-2.5 py-1 sm:px-3 sm:py-1 rounded-full border border-red-400/40 text-[11px] font-bold shrink-0">
              <span className="w-2 h-2 rounded-full bg-red-500 animate-ping" />
              <span className="hidden sm:inline">실시간 카메라 작동 중</span>
              <span className="inline sm:hidden">REC</span>
            </div>
          )}

          <span className="hidden sm:inline text-xs font-bold text-white/90 break-keep">
            무드 재생 중 <strong className="text-white">(3곡 중 {songCycleCount}번째 곡)</strong>
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={handleCameraButtonClick}
            className="flex items-center gap-1.5 text-xs font-bold bg-black/80 hover:bg-black text-white px-3 py-1.5 sm:px-4 sm:py-2 rounded-xl border border-white/30 shadow-lg active:scale-95 transition-all cursor-pointer"
            title={isWebcamActive ? '실시간 표정을 다시 측정하여 음악 추천 받기' : '카메라 연결하기'}
          >
            <Camera className="w-3.5 h-3.5 text-white" />
            <span className="hidden sm:inline">{isWebcamActive ? '표정 다시 측정하기' : '카메라 연결하기'}</span>
            <span className="inline sm:hidden">{isWebcamActive ? '표정 다시 측정' : '카메라 연결'}</span>
          </button>
        </div>
      </div>

      {/* 2. LLM Comment Card */}
      <div className="bg-white/15 border border-white/30 p-5 rounded-3xl backdrop-blur-2xl flex items-start gap-3 shadow-2xl">
        <Sparkles className="w-5 h-5 text-white shrink-0 mt-0.5 animate-bounce" />
        <p className="text-sm font-medium text-white leading-relaxed break-keep">
          "{llmComment}"
        </p>
      </div>

      {/* 3. 오디오 플레이어 컨트롤러 */}
      <div className="bg-white/15 backdrop-blur-2xl p-6 rounded-3xl border border-white/30 shadow-[0_8px_32px_0_rgba(0,0,0,0.25)] flex flex-col sm:flex-row items-center justify-between gap-4 select-none">
        <div className="flex items-center gap-4 w-full sm:w-auto truncate">
          <img
            src={currentTrack?.albumCoverUrl || DEFAULT_COVER_FALLBACK}
            alt={currentTrack?.title || 'album cover'}
            onError={(e) => {
              (e.target as HTMLImageElement).src = DEFAULT_COVER_FALLBACK;
            }}
            className="w-14 h-14 rounded-2xl object-cover border border-white/30 shadow-md shrink-0"
          />
          <div className="truncate">
            <h4 className="text-sm sm:text-base font-black text-white truncate break-keep">
              {currentTrack?.title || '트랙을 선택해 주세요'}
            </h4>
            <p className="text-xs text-white/70 font-bold truncate mt-0.5 break-keep">
              {currentTrack?.artist || 'Moody'}
            </p>
          </div>
        </div>

        <div className="flex flex-col items-center gap-2.5 w-full sm:w-auto">
          <div className="flex items-center gap-3">
            <button
              onClick={handleToggleShuffle}
              className={`p-2.5 rounded-xl border border-white/30 transition-colors cursor-pointer ${
                isShuffle ? 'bg-black text-white' : 'bg-white/20 backdrop-blur-md text-white hover:bg-white/30'
              }`}
              title="셔플 재생"
            >
              <Shuffle className="w-4 h-4" />
            </button>

            <button
              onClick={handlePrevTrack}
              className="p-2.5 rounded-xl border border-white/30 bg-white/20 backdrop-blur-md hover:bg-white/30 text-white cursor-pointer"
            >
              <SkipBack className="w-4 h-4 fill-current" />
            </button>

            <button
              onClick={togglePlay}
              disabled={!currentTrack || (isLoadingTracks && !overridePlayTrack)}
              className="p-4 rounded-2xl bg-black text-white border border-white/40 hover:bg-black/80 shadow-xl active:scale-95 transition-all cursor-pointer"
            >
              {isPlaying ? <Pause className="w-6 h-6 fill-current" /> : <Play className="w-6 h-6 fill-current ml-0.5" />}
            </button>

            <button
              onClick={handleNextTrack}
              className="p-2.5 rounded-xl border border-white/30 bg-white/20 backdrop-blur-md hover:bg-white/30 text-white cursor-pointer"
            >
              <SkipForward className="w-4 h-4 fill-current" />
            </button>

            <button
              onClick={handleToggleRepeat}
              className={`p-2.5 rounded-xl border border-white/30 transition-colors cursor-pointer ${
                repeatMode !== 'off' ? 'bg-black text-white' : 'bg-white/20 backdrop-blur-md text-white hover:bg-white/30'
              }`}
              title={repeatMode === 'one' ? '한곡 반복' : repeatMode === 'all' ? '전체 반복' : '반복 없음'}
            >
              {repeatMode === 'one' ? <Repeat1 className="w-4 h-4" /> : <Repeat className="w-4 h-4" />}
            </button>
          </div>

          <div className="w-full sm:w-72 bg-white/20 h-2 rounded-full overflow-hidden border border-white/30">
            <div
              className="bg-white h-full transition-all duration-200"
              style={{ width: `${(currentTime / duration) * 100}%` }}
            />
          </div>
        </div>
      </div>

      {/* 4. 오늘의 추천 플레이리스트 메인 리스트 뷰 */}
      <div className="pt-2 select-none">
        <div className="flex items-center justify-between mb-4 pb-2 border-b border-white/20 gap-2">
          <h3 className="text-base font-black text-white flex items-center gap-2 break-keep">
            <ListMusic className="w-5 h-5 text-white" />
            오늘의 추천 플레이리스트
          </h3>
          <div className="flex items-center gap-2">
            <button
              onClick={handleRefreshPlaylist}
              disabled={isLoadingTracks}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/20 hover:bg-white/35 border border-white/30 text-xs font-bold text-white transition-all shadow active:scale-95 cursor-pointer disabled:opacity-50"
              title="새로운 추천 플레이리스트 다시 불러오기"
            >
              <RotateCw className={`w-3.5 h-3.5 ${isLoadingTracks ? 'animate-spin' : ''}`} />
              <span>새로고침</span>
            </button>
            <span className="text-xs font-bold text-white/60 hidden xs:inline">30초 미리듣기</span>
          </div>
        </div>

        <div className="space-y-2">
          {tracks.map((t, idx) => {
            const isSelected = currentTrackIndex === idx;
            return (
              <div
                key={t.id + idx}
                onClick={() => {
                  if (isSelected) {
                    togglePlay();
                  } else {
                    setCurrentTrackIndex(idx);
                    setIsPlaying(true);
                  }
                }}
                className={`group flex items-center justify-between p-3 rounded-2xl border transition-all cursor-pointer bg-white/15 backdrop-blur-2xl ${
                  isSelected
                    ? 'border-white bg-white/25 shadow-lg scale-[1.01]'
                    : 'border-white/25 hover:bg-white/25 hover:border-white/40'
                }`}
              >
                <div className="flex items-center gap-3.5 truncate">
                  <span className={`text-xs font-black w-6 text-center shrink-0 ${isSelected ? 'text-white font-extrabold' : 'text-white/60 group-hover:text-white'}`}>
                    {String(idx + 1).padStart(2, '0')}
                  </span>
                  
                  <div className="relative w-12 h-12 rounded-xl overflow-hidden border border-white/30 shrink-0 shadow-md">
                    <img
                      src={t.albumCoverUrl || DEFAULT_COVER_FALLBACK}
                      alt={t.title}
                      onError={(e) => {
                        (e.target as HTMLImageElement).src = DEFAULT_COVER_FALLBACK;
                      }}
                      className="w-full h-full object-cover"
                    />
                    {isSelected && isPlaying && (
                      <div className="absolute inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center">
                        <div className="flex items-end gap-0.5 h-4">
                          <div className="w-1 bg-white animate-pulse h-full" />
                          <div className="w-1 bg-white animate-pulse h-2 delay-75" />
                          <div className="w-1 bg-white animate-pulse h-3 delay-150" />
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="truncate">
                    <h4 className={`text-sm font-bold truncate ${isSelected ? 'text-white font-extrabold' : 'text-white group-hover:text-purple-200'}`}>
                      {t.title}
                    </h4>
                    <p className="text-xs text-white/70 truncate mt-0.5">
                      {t.artist}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0 ml-3">
                  {/* 보관함 저장 버튼 */}
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      if (onSaveTrackToLibrary) onSaveTrackToLibrary(t);
                    }}
                    className="p-2.5 rounded-full bg-white/15 hover:bg-white/30 border border-white/30 text-white transition-all shadow-md active:scale-95 cursor-pointer"
                    title="플레이리스트에 저장"
                  >
                    <FolderPlus className="w-3.5 h-3.5" />
                  </button>

                  {/* 재생 버튼 */}
                  <button
                    className={`p-2.5 rounded-full text-xs font-bold transition-all shadow-md active:scale-95 cursor-pointer ${
                      isSelected && isPlaying
                        ? 'bg-black text-white shadow-black/40 scale-105 border border-white/40'
                        : 'bg-white/20 hover:bg-white/35 border border-white/30 text-white'
                    }`}
                  >
                    {isSelected && isPlaying ? (
                      <Pause className="w-3.5 h-3.5 fill-current" />
                    ) : (
                      <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                    )}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <ViewfinderModal
        isOpen={isViewfinderOpen}
        onClose={() => {
          setIsViewfinderOpen(false);
        }}
        videoRef={webcamVideoRef}
        stream={webcamStream}
        currentEmotion={currentEmotion}
        currentResult={webcamEmotionResult}
        isWebcamActive={isWebcamActive}
        permissionError={webcamPermissionError}
        isModelActive={isEmotionModelActive}
        modelLoadError={emotionModelLoadError}
        onRetryLoadModel={retryLoadEmotionModel}
        facingMode={facingMode}
        onToggleFacingMode={toggleFacingMode}
        emotionEngine={emotionEngine}
        onChangeEngine={handleChangeEngine}
        jevConsentGiven={jevConsentGiven}
        onJevConsent={handleJevConsent}
        activeEngine={activeEmotionEngine}
        jevLatencyMs={lastJevLatencyMs}
        jevAvailable={jevAvailable}
        framingHint={framingHint}
        onStartWebcam={startWebcam}
        onStopWebcam={stopWebcam}
        onApplyEmotion={(selectedEmotion) => {
          setCurrentEmotion(selectedEmotion);
          fetchMoodData(selectedEmotion);
          setIsPlaying(true);
          setIsViewfinderOpen(false);
          songsSincePlaylistRefreshRef.current = 0;
        }}
      />
    </div>
  );
});

RetroTurntable.displayName = 'RetroTurntable';
