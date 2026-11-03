'use client';

export const dynamic = 'force-dynamic';

import React, { useState, useEffect, useRef, useMemo } from 'react';
import { GroupRoomView } from '@/components/group/GroupRoomView';
import { ArtistHeaderModal } from '@/components/artist/ArtistHeaderModal';
import { RetroTurntable, RetroTurntableHandle, NowPlayingMeta } from '@/components/turntable/RetroTurntable';
import { ExploreView } from '@/components/explore/ExploreView';
import { LibraryView } from '@/components/library/LibraryView';
import { SocialAuthModal } from '@/components/auth/SocialAuthModal';
import NicknameSetupModal from '@/components/auth/NicknameSetupModal';
import Modal from '@/components/common/Modal';
import { DraggableSearchModal } from '@/components/search/DraggableSearchModal';
import { SaveToLibraryModal } from '@/components/library/SaveToLibraryModal';
import { Users, LogOut, Compass, Folder, Home, ArrowRight, Play, Pause, X, ChevronLeft, ChevronRight, ChevronDown, ChevronUp, Music, Disc, Search, Shuffle, Repeat, Repeat1, Link as LinkIcon, UserPlus, SkipForward, Sparkles } from 'lucide-react';
import { signOutUser, createLocalSession, getLocalSession } from '@/lib/auth/providers';
import { supabase } from '@/lib/supabase/client';
import { fetchUserProfileById, fetchLatestProfileByProvider, fetchUserSavedPlaylists, getOrCreateGroupInviteCode, joinGroupByInviteCode } from '@/lib/supabase/services';
import { itunesMusicAdapter, DEFAULT_COVER_FALLBACK } from '@/lib/music/itunesAdapter';
import { Playlist, Track } from '@/lib/music/types';
import { PopularArtist, POPULAR_ARTISTS, ARTIST_FALLBACK_TRACKS } from '@/lib/music/popularArtists';
import { useLoading } from '@/context/LoadingContext';






export default function HomePage() {
  const [activeTab, setActiveTab] = useState<'home' | 'explore' | 'library' | 'group'>('home');
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [currentUser, setCurrentUser] = useState<any>(null);
  // 마운트 시(특히 소셜 로그인 콜백으로 새로고침된 직후) 로그인 상태를 아직
  // 확인 중인 짧은 구간. 이 동안은 activeTab 기본값(home)이 아직 로그인
  // 여부와 맞지 않을 수 있어, 로그인 안 된 사용자용 화면이 잘못 깜빡이며
  // 노출되는 문제가 있었다. 확인이 끝나기 전까지는 로딩 화면만 보여준다.
  const [isAuthResolving, setIsAuthResolving] = useState(false);
  const [timeGreeting, setTimeGreeting] = useState('Moody와 함께 시작하기');
  const [popularArtists, setPopularArtists] = useState<PopularArtist[]>(POPULAR_ARTISTS);

  // 아티스트 음원 모달 상태
  const [selectedArtist, setSelectedArtist] = useState<PopularArtist | null>(null);
  const [artistTracks, setArtistTracks] = useState<Track[]>([]);
  const [isLoadingArtistTracks, setIsLoadingArtistTracks] = useState(false);
  const [playingTrackIndex, setPlayingTrackIndex] = useState<number | null>(null);
  const [isPlayingModalAudio, setIsPlayingModalAudio] = useState(false);
  const modalAudioRef = useRef<HTMLAudioElement | null>(null);

  // 마우스 드래그 & 휠 수평 스크롤 관련 레일 ref 및 드래그 상태
  const artistRailRef = useRef<HTMLDivElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [startX, setStartX] = useState(0);
  const [scrollLeftPos, setScrollLeftPos] = useState(0);
  const [hasDragged, setHasDragged] = useState(false);

  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    setIsDragging(true);
    setHasDragged(false);
    if (artistRailRef.current) {
      setStartX(e.pageX - artistRailRef.current.offsetLeft);
      setScrollLeftPos(artistRailRef.current.scrollLeft);
    }
  };

  const handleMouseLeave = () => {
    setIsDragging(false);
  };

  const handleMouseUp = () => {
    setIsDragging(false);
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!isDragging || !artistRailRef.current) return;
    e.preventDefault();
    const x = e.pageX - artistRailRef.current.offsetLeft;
    const walk = (x - startX) * 1.5;
    if (Math.abs(walk) > 5) {
      setHasDragged(true);
    }
    artistRailRef.current.scrollLeft = scrollLeftPos - walk;
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (artistRailRef.current && e.deltaY !== 0) {
      artistRailRef.current.scrollLeft += e.deltaY;
    }
  };

  const handleArtistClickWithCheck = (artist: PopularArtist) => {
    if (hasDragged) return;
    handleArtistClick(artist);
  };

  const [isNicknameModalOpen, setIsNicknameModalOpen] = useState(false);
  const [isWarningNotice, setIsWarningNotice] = useState(false);

  const [isSearchModalOpen, setIsSearchModalOpen] = useState(false);
  const [isSaveModalOpen, setIsSaveModalOpen] = useState(false);
  const [saveModalTrack, setSaveModalTrack] = useState<Track | null>(null);
  const [priorityTrack, setPriorityTrack] = useState<Track | null>(null);
  // 음원 검색 모달에서 "우선 재생"으로 고른 곡. priorityTrack과 달리 오늘의
  // 추천 플레이리스트 목록에는 추가되지 않고, 상단 플레이어에서만 재생된다.
  const [searchPreviewTrack, setSearchPreviewTrack] = useState<Track | null>(null);
  // 홈 턴테이블(RetroTurntable)을 바깥에서 직접 제어(재생/일시정지 토글)하기 위한 ref.
  const turntableRef = useRef<RetroTurntableHandle | null>(null);
  const [nowPlayingTrack, setNowPlayingTrack] = useState<Track | null>(null);
  const [isHomeAudioPlaying, setIsHomeAudioPlaying] = useState(false);
  const [nowPlayingMeta, setNowPlayingMeta] = useState<NowPlayingMeta | null>(null);
  const [isFloatingPlayerVisible, setIsFloatingPlayerVisible] = useState(true);

  // 둘러보기/내 플레이리스트에서 "재생하기" 버튼을 눌렀을 때 공통으로 쓰는 핸들러.
  const handlePlayPlaylist = (playlist: Playlist) => {
    if (playlist.tracks && playlist.tracks.length > 0) {
      turntableRef.current?.playCustomPlaylist(playlist.tracks, 0, playlist.title || '내 플레이리스트');
      setIsFloatingPlayerVisible(true);
    } else {
      setGlobalNoticeModal({ title: '재생 불가', description: '플레이리스트에 등록된 트랙이 없습니다.' });
    }
  };

  // 그룹 룸 탭: 내가 만든 is_group=true 플레이리스트 목록
  // (초대코드/멤버가입 등 실제 그룹 공유 기능은 이번 범위에 포함하지 않음.
  //  mood_groups/mood_group_members 테이블은 존재하지만 애플리케이션에서
  //  아직 사용하지 않으므로, 우선 "내 소유의 그룹 플레이리스트" 목록만 보여줌)
  const [groupPlaylists, setGroupPlaylists] = useState<Playlist[]>([]);
  const [isLoadingGroupPlaylists, setIsLoadingGroupPlaylists] = useState(false);
  const [expandedLibraryId, setExpandedLibraryId] = useState<string | null>(null);

  // 초대 코드/링크 직접 입력으로 그룹 룸 참여하는 상태 및 함수
  const [inviteCodeInput, setInviteCodeInput] = useState('');
  const [isJoiningGroupByInput, setIsJoiningGroupByInput] = useState(false);

  const handleJoinGroupByInput = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = inviteCodeInput.trim();
    if (!trimmed) return;

    if (!currentUser?.id) {
      setGlobalNoticeModal({ title: '로그인 필요', description: '그룹 룸에 참여하려면 로그인이 필요합니다.' });
      setIsAuthModalOpen(true);
      return;
    }

    let rawCode = trimmed;
    if (rawCode.includes('/group/')) {
      const parts = rawCode.split('/group/');
      rawCode = parts[parts.length - 1].split('?')[0].split('#')[0].trim();
    }

    if (!rawCode) {
      setGlobalNoticeModal({ title: '입력 오류', description: '올바른 초대 코드 또는 링크를 입력해 주세요.' });
      return;
    }

    setIsJoiningGroupByInput(true);
    try {
      const result = await joinGroupByInviteCode(rawCode, currentUser.id);
      if (result.success) {
        setGlobalNoticeModal({
          title: '그룹 룸 참여 완료',
          description: `${result.title ? `"${result.title}" ` : ''}그룹 룸에 참여했어요!`,
        });
        setInviteCodeInput('');
        const playlists = await fetchUserSavedPlaylists(currentUser.id);
        const groupOnly = (playlists || []).filter(
          (pl: any) => pl?.isGroup === true || pl?.is_group === true
        );
        setGroupPlaylists(groupOnly);
        setActiveTab('group');
      } else if (result.code === 'own_group') {
        setGlobalNoticeModal({
          title: '내 그룹 룸 안내',
          description: '내가 만든 그룹 룸이에요. 그룹 룸 목록에서 바로 확인하실 수 있어요!',
        });
        setInviteCodeInput('');
        setActiveTab('group');
      } else if (result.code === 'already_member') {
        setGlobalNoticeModal({
          title: '참여 중인 그룹 룸',
          description: '이미 참여 중인 그룹 룸이에요! 그룹 룸 탭에서 확인해 보세요.',
        });
        setInviteCodeInput('');
        setActiveTab('group');
      } else if (result.code === 'group_full') {
        setGlobalNoticeModal({
          title: '참여 불가',
          description: '그룹 룸 인원이 가득 찼어요',
        });
        setInviteCodeInput('');
      } else if (result.code === 'not_found' || result.code === 'invalid_code') {
        setGlobalNoticeModal({
          title: '참여 실패',
          description: '유효하지 않거나 존재하지 않는 초대 코드/링크입니다.',
        });
      } else {
        setGlobalNoticeModal({
          title: '참여 실패',
          description: result.error || '그룹 룸 참여 처리 중 오류가 발생했습니다.',
        });
      }
    } catch (err) {
      console.error('Join group error:', err);
      setGlobalNoticeModal({ title: '오류 발생', description: '그룹 룸 참여 처리 중 오류가 발생했습니다.' });
    } finally {
      setIsJoiningGroupByInput(false);
    }
  };

  // 그룹 룸 상단 필터 바: 카테고리 대신 "방장(DJ)" 닉네임 기준으로 필터링한다.
  // 같은 방장이 만든 그룹이 여러 개일 수 있으니 방장별로 한 번씩만 칩을 만든다.
  const [selectedGroupOwnerKey, setSelectedGroupOwnerKey] = useState<string>('전체');
  const groupOwnerOptions = useMemo(() => {
    const map = new Map<string, string>();
    groupPlaylists.forEach((pl: any) => {
      const key = pl.ownerId || pl.ownerNickname || 'unknown';
      const label = pl.ownerNickname || '방장';
      if (!map.has(key)) map.set(key, label);
    });
    return Array.from(map.entries()).map(([key, label]) => ({ key, label }));
  }, [groupPlaylists]);
  const filteredGroupPlaylists = useMemo(() => {
    if (selectedGroupOwnerKey === '전체') return groupPlaylists;
    return groupPlaylists.filter((pl: any) => (pl.ownerId || pl.ownerNickname || 'unknown') === selectedGroupOwnerKey);
  }, [groupPlaylists, selectedGroupOwnerKey]);

  // 그룹 룸 전용 인라인 플레이어 상태 (내 보관함과 동일한 방식으로,
  // 홈 탭으로 넘어가지 않고 그룹 룸 페이지 안에서 바로 재생한다)
  const [groupInlineQueue, setGroupInlineQueue] = useState<Track[]>([]);
  const [groupPlayingPlaylistId, setGroupPlayingPlaylistId] = useState<string | null>(null);
  const [groupCurrentTrackIndex, setGroupCurrentTrackIndex] = useState(0);
  const [isGroupPlayingInline, setIsGroupPlayingInline] = useState(false);
  // 반복 재생 모드: 'off' = 마지막 곡까지 다 들으면 정지(기존 기본 동작),
  // 'all' = 큐 전체 반복, 'one' = 지금 재생 중인 곡만 무한 반복.
  const [groupRepeatMode, setGroupRepeatMode] = useState<'off' | 'all' | 'one'>('off');
  const groupAudioRef = useRef<HTMLAudioElement | null>(null);
  const groupCurrentTrack = groupInlineQueue[groupCurrentTrackIndex] || null;

  useEffect(() => {
    if (groupAudioRef.current && groupCurrentTrack) {
      groupAudioRef.current.src = groupCurrentTrack.previewUrl;
      if (isGroupPlayingInline) {
        groupAudioRef.current.play().catch((e) => console.warn('Group inline autoplay handled:', e));
      }
    }
  }, [groupCurrentTrackIndex, groupInlineQueue]);

  const toggleGroupInlinePlay = () => {
    if (!groupAudioRef.current || !groupCurrentTrack) return;
    if (isGroupPlayingInline) {
      groupAudioRef.current.pause();
      setIsGroupPlayingInline(false);
    } else {
      groupAudioRef.current.play().then(() => setIsGroupPlayingInline(true)).catch(console.error);
    }
  };

  const handleGroupTrackEnded = () => {
    // 한곡 반복: 지금 곡을 처음부터 다시 재생한다.
    if (groupRepeatMode === 'one') {
      if (groupAudioRef.current) {
        groupAudioRef.current.currentTime = 0;
        groupAudioRef.current.play().catch((e) => console.warn('Group repeat-one replay handled:', e));
      }
      return;
    }
    if (groupCurrentTrackIndex < groupInlineQueue.length - 1) {
      setGroupCurrentTrackIndex((prev) => prev + 1);
    } else if (groupRepeatMode === 'all') {
      // 전체 반복: 큐 끝까지 다 들으면 처음 곡으로 돌아간다.
      setGroupCurrentTrackIndex(0);
    } else {
      setIsGroupPlayingInline(false);
    }
  };

  // 반복 모드를 반복 없음 → 전체 반복 → 한곡 반복 순으로 순환 전환한다.
  const handleToggleGroupRepeat = (e: React.MouseEvent) => {
    e.stopPropagation();
    setGroupRepeatMode((prev) => (prev === 'off' ? 'all' : prev === 'all' ? 'one' : 'off'));
  };

  // 그룹 룸 플레이리스트 순차/셔플 재생 (홈으로 이동하지 않고 그룹 룸 안에서 재생)
  const handlePlayGroupPlaylistInline = (playlist: Playlist, shuffle = false) => {
    if (!playlist.tracks || playlist.tracks.length === 0) {
      setGlobalNoticeModal({ title: '재생 불가', description: '플레이리스트에 등록된 트랙이 없습니다.' });
      return;
    }

    if (groupPlayingPlaylistId === playlist.id && groupInlineQueue.length > 0 && !shuffle) {
      toggleGroupInlinePlay();
      return;
    }

    let list = [...playlist.tracks];
    if (shuffle) {
      list.sort(() => Math.random() - 0.5);
    }
    setGroupPlayingPlaylistId(playlist.id);
    setGroupInlineQueue(list);
    setGroupCurrentTrackIndex(0);
    setIsGroupPlayingInline(true);
  };

  // 그룹 룸 개별 트랙 즉시 재생
  const handlePlayGroupTrack = (playlist: Playlist, track: Track) => {
    const isTrackActive = groupPlayingPlaylistId === playlist.id && groupCurrentTrack?.id === track.id;
    if (isTrackActive) {
      toggleGroupInlinePlay();
      return;
    }
    setGroupPlayingPlaylistId(playlist.id);
    setGroupInlineQueue([track]);
    setGroupCurrentTrackIndex(0);
    setIsGroupPlayingInline(true);
  };

  // 방장이 그룹 초대 링크를 복사해서 초대하고 싶은 사람에게 보낼 수 있도록.
  // 플레이리스트에 초대 코드가 이미 있으면(mood_groups) 그대로 쓰고,
  // (예전에 만들어진 그룹이라) 없으면 새로 만든 뒤 복사한다.
  const handleCopyGroupInviteLink = async (playlist: Playlist) => {
    if (!currentUser?.id) return;
    let code = playlist.shareSlug || playlist.inviteCode;
    if (!code) {
      code = (await getOrCreateGroupInviteCode(playlist.id, currentUser.id)) || playlist.id;
    }
    const link = `${window.location.origin}/group/${code}`;
    navigator.clipboard.writeText(link);
    setGlobalNoticeModal({ title: '초대 링크 복사', description: '그룹 초대 링크가 복사되었습니다. 초대하고 싶은 사람에게 보내보세요.' });
  };

  // 초대 링크(/group/[code])를 통해 들어온 사람을 로그인/닉네임 설정 완료 후
  // 실제 그룹 멤버로 등록한다. localStorage에서 대기 중인 코드를 먼저 지우고 나서
  // 처리하므로, 여러 곳에서 거의 동시에 호출돼도 중복 참여 처리되지 않는다.
  const processPendingGroupInvite = async (userId: string) => {
    if (typeof window === 'undefined') return;
    const pendingCode = localStorage.getItem('mood_pending_invite_code');
    if (!pendingCode) return;
    localStorage.removeItem('mood_pending_invite_code');

    try {
      const result = await joinGroupByInviteCode(pendingCode, userId);
      if (result.success) {
        setGlobalNoticeModal({
          title: '그룹 룸 참여 완료',
          description: `${result.title ? `"${result.title}" ` : ''}그룹 룸에 참여했어요!`,
        });
        const playlists = await fetchUserSavedPlaylists(userId);
        const groupOnly = (playlists || []).filter(
          (pl: any) => pl?.isGroup === true || pl?.is_group === true
        );
        setGroupPlaylists(groupOnly);
        setActiveTab('group');
      } else if (result.code === 'own_group') {
        setGlobalNoticeModal({
          title: '내 그룹 룸 안내',
          description: '내가 만든 그룹 룸이에요. 그룹 룸 목록에서 바로 확인하실 수 있어요!',
        });
        setActiveTab('group');
      } else if (result.code === 'already_member') {
        setGlobalNoticeModal({
          title: '참여 중인 그룹 룸',
          description: '이미 참여 중인 그룹 룸이에요!',
        });
        setActiveTab('group');
      } else if (result.code === 'group_full') {
        setGlobalNoticeModal({
          title: '참여 불가',
          description: '그룹 룸 인원이 가득 찼어요',
        });
      } else if (result.code === 'not_found' || result.code === 'invalid_code') {
        setGlobalNoticeModal({ title: '참여 실패', description: '유효하지 않거나 만료된 초대 링크예요.' });
      } else {
        setGlobalNoticeModal({ title: '참여 실패', description: result.error || '유효하지 않거나 만료된 초대 링크예요.' });
      }
    } catch (e) {
      console.error('Process pending group invite error:', e);
      setGlobalNoticeModal({ title: '그룹 참여 중 오류', description: '잠시 후 그룹 룸 탭에서 다시 시도해주세요.' });
    }
  };

  const checkUserNeedsNickname = async (user: any, forceModalOnDefault = false) => {
    if (!user || !user.id) return;
    try {
      const dbProfile = await fetchUserProfileById(user.id);
      const targetProfile = dbProfile || user;

      // 1. 관리자 변경 요청 수신 상태 (PENDING) 인 경우 -> 경고 문구와 함께 모달 강제 팝업
      if (targetProfile.nickname_status === 'PENDING') {
        setCurrentUser(targetProfile);
        setIsWarningNotice(true);
        setIsNicknameModalOpen(true);
        return;
      }

      // 2. 이미 정식 별명이 있거나 유저가 직접 수동으로 모달을 연 경우에는 폴링이 모달을 강제로 닫지 않도록 보호
      const currentNick = targetProfile.nickname || user.nickname || '';
      const isPlaceholder =
          !currentNick ||
          currentNick.startsWith('네이버') ||
          currentNick.startsWith('카카오') ||
          currentNick === 'Moody 리스너' ||
          currentNick === '리스너';

      if (!isPlaceholder) {
        setCurrentUser(targetProfile);
        processPendingGroupInvite(targetProfile.id);
        return;
      }

      // 3. 소셜 로그인 완료 직후(forceModalOnDefault = true) 무닉네임 유저인 경우에만 팝업
      if (forceModalOnDefault && isPlaceholder) {
        setIsWarningNotice(false);
        setIsNicknameModalOpen(true);
      }
    } catch (e) {
      console.error('Check nickname error:', e);
    }
  };

  useEffect(() => {
    // iTunes API에서 각 가수의 진짜 공식 앨범 커버 이미지 실시간 가져오기 (API 프록시 경유)
    const fetchArtistAvatars = async () => {
      const updated = await Promise.all(
          POPULAR_ARTISTS.map(async (art) => {
            try {
              const tracks = await itunesMusicAdapter.searchTracksByQuery(art.query, 1);
              if (tracks && tracks[0] && tracks[0].albumCoverUrl) {
                return { ...art, avatarUrl: tracks[0].albumCoverUrl };
              }
            } catch (e) {
              console.warn('Artist artwork fetch exception:', e);
            }
            return art;
          })
      );
      setPopularArtists(updated);
    };

    fetchArtistAvatars();

    const hour = new Date().getHours();
    if (hour >= 5 && hour < 12) {
      setTimeGreeting('아침을 Moody와 함께 시작하기');
    } else if (hour >= 12 && hour < 18) {
      setTimeGreeting('나른한 점심, 내 표정으로 음악 듣기');
    } else if (hour >= 18 && hour < 22) {
      setTimeGreeting('하루를 마감하며 감성 음악 듣기');
    } else if (hour >= 22 || hour < 2) {
      setTimeGreeting('조용한 밤, 레트로 LP와 함께하기');
    } else {
      setTimeGreeting('깊은 새벽, 차분한 선율 듣기');
    }

    // 소셜 로그인 리다이렉트 콜백(Naver/Kakao) 처리 시에만 로딩 화면을 띄우고,
    // 일반 접속/새로고침은 즉시 랜딩 화면을 그린다.
    const authInitPromises: Promise<any>[] = [];

    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const provider = params.get('login_provider');
      const paramProfileId = params.get('profile_id');
      const loginFailed = params.get('login_error') === '1';
      if (provider === 'naver' || provider === 'kakao') {
        setIsAuthResolving(true);
        window.history.replaceState({}, document.title, window.location.pathname);
        authInitPromises.push((async () => {
          let existingProfile = null;

          // 1. 서버 콜백이 넘겨준 profile_id 읽기 (URL 파라미터 우선, 없으면 전달용 쿠키)
          const cookieMatch = document.cookie.match(/(?:^|; )mood_oauth_profile_id=([^;]*)/);
          const cookieProfileId = cookieMatch ? decodeURIComponent(cookieMatch[1]) : null;
          // 전달용 쿠키는 한 번 읽으면 바로 지운다. 남겨 두면 다음에 다른 제공자로
          // 로그인할 때 이전 계정의 ID가 그대로 쓰여 계정이 섞인다.
          document.cookie = 'mood_oauth_profile_id=; Max-Age=0; path=/';

          const targetProfileId = loginFailed ? null : (paramProfileId || cookieProfileId);

          if (targetProfileId) {
            const fetchedProfile = await fetchUserProfileById(targetProfileId);
            // 2. 지금 로그인한 제공자의 프로필일 때만 인정한다.
            //    (카카오로 로그인했는데 네이버 프로필이 붙는 일을 막는다)
            if (fetchedProfile && fetchedProfile.auth_provider === provider) {
              existingProfile = fetchedProfile;
            }
          }

          // 3. 프로필 복원 및 닉네임 설정 여부 판단
          if (existingProfile) {
            const isPlaceholderNickname =
              !existingProfile.nickname ||
              existingProfile.nickname.startsWith(provider === 'naver' ? '네이버' : '카카오');
            createLocalSession(existingProfile);
            setCurrentUser(existingProfile);
            checkUserNeedsNickname(existingProfile, isPlaceholderNickname);
          } else {
            // 서버가 계정을 확인하지 못한 경우: 임의의 프로필을 만들거나 이전 계정을
            // 되살리지 않고, 실패를 알린 뒤 로그인 전 화면에 머문다.
            setGlobalNoticeModal({
              title: '로그인 실패',
              description: `${provider === 'naver' ? '네이버' : '카카오'} 계정 확인에 실패했습니다. 잠시 후 다시 시도해 주세요.`,
            });
          }
        })());
      } else {
        const localUser = getLocalSession();
        if (localUser) {
          setCurrentUser(localUser);
          checkUserNeedsNickname(localUser, false);
        }
      }
    }

    // 2. Supabase 세션 체크 (배경에서 비동기로 수행하여 화면 렌더링을 막지 않음)
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session?.user) {
        const u = {
          id: session.user.id,
          nickname: session.user.user_metadata?.full_name || session.user.email?.split('@')[0] || '리스너',
          avatar_url: session.user.user_metadata?.avatar_url,
        };
        createLocalSession(u);
        setCurrentUser(u);
        checkUserNeedsNickname(u, false);
      }
    });

    if (authInitPromises.length > 0) {
      Promise.all(authInitPromises).finally(() => setIsAuthResolving(false));
    }

    const { data: authListener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session?.user) {
        const u = {
          id: session.user.id,
          nickname: session.user.user_metadata?.full_name || session.user.email?.split('@')[0] || '리스너',
          avatar_url: session.user.user_metadata?.avatar_url,
        };
        createLocalSession(u);
        setCurrentUser(u);
        checkUserNeedsNickname(u);
      } else {
        // localUser 없는 경우에만 null 처리
        const localUser = getLocalSession();
        if (!localUser) {
          setCurrentUser(null);
        }
      }
    });

    return () => {
      authListener.subscription.unsubscribe();
    };
  }, []);

  // 3. 로그인된 유저의 관리자 별명 변경 요청 상태 실시간 및 주기적(3초) 폴링 감지
  useEffect(() => {
    if (!currentUser || !currentUser.id) return;

    // 주기적 3초 상태 폴링
    const intervalId = setInterval(() => {
      checkUserNeedsNickname(currentUser, false);
    }, 3000);

    // Supabase Realtime 채널 구독
    const channel = supabase
        .channel(`profile_status_${currentUser.id}`)
        .on(
            'postgres_changes',
            {
              event: 'UPDATE',
              schema: 'public',
              table: 'mood_profiles',
              filter: `id=eq.${currentUser.id}`,
            },
            (payload) => {
              if (payload.new && payload.new.nickname_status === 'PENDING') {
                setCurrentUser(payload.new);
                setIsWarningNotice(true);
                setIsNicknameModalOpen(true);
              }
            }
        )
        .subscribe();

    return () => {
      clearInterval(intervalId);
      supabase.removeChannel(channel);
    };
  }, [currentUser?.id]);

  // 4. 그룹 룸 탭 진입 시, 내가 만든 is_group=true 플레이리스트 목록 조회
  useEffect(() => {
    if (activeTab !== 'group' || !currentUser?.id) return;

    let cancelled = false;
    setIsLoadingGroupPlaylists(true);

    fetchUserSavedPlaylists(currentUser.id)
        .then((playlists) => {
          if (cancelled) return;
          // 서비스 레이어가 DB 컬럼(is_group)을 그대로 내려줄 수도, camelCase(isGroup)로
          // 매핑해 내려줄 수도 있어 두 케이스를 모두 방어적으로 체크함.
          const groupOnly = (playlists || []).filter(
              (pl: any) => pl?.isGroup === true || pl?.is_group === true
          );
          setGroupPlaylists(groupOnly);
        })
        .catch((err) => {
          console.error('Group playlists fetch error:', err);
          if (!cancelled) setGroupPlaylists([]);
        })
        .finally(() => {
          if (!cancelled) setIsLoadingGroupPlaylists(false);
        });

    return () => {
      cancelled = true;
    };
  }, [activeTab, currentUser?.id]);

  const [globalNoticeModal, setGlobalNoticeModal] = useState<{ title: string; description: string } | null>(null);

  const handleLogout = async () => {
    await signOutUser();
    setCurrentUser(null);
    setActiveTab('home');
    setGlobalNoticeModal({ title: '로그아웃 완료', description: '성공적으로 로그아웃 되었습니다.' });
  };

  const { showLoading, hideLoading } = useLoading();

  const handleArtistClick = async (artist: PopularArtist) => {
    setSelectedArtist(artist);
    setIsLoadingArtistTracks(true);
    setPlayingTrackIndex(null);
    setIsPlayingModalAudio(false);
    if (modalAudioRef.current) {
      modalAudioRef.current.pause();
    }

    try {
      const tracks = await itunesMusicAdapter.searchTracksByQuery(artist.query, 10);
      if (tracks && tracks.length > 0) {
        setArtistTracks(tracks);
        setPlayingTrackIndex(null);
        setIsPlayingModalAudio(false);
      } else if (ARTIST_FALLBACK_TRACKS[artist.id]) {
        setArtistTracks(ARTIST_FALLBACK_TRACKS[artist.id]);
        setPlayingTrackIndex(null);
        setIsPlayingModalAudio(false);
      } else {
        setArtistTracks([]);
      }
    } catch (err) {
      console.error('Artist track fetch error:', err);
      if (ARTIST_FALLBACK_TRACKS[artist.id]) {
        setArtistTracks(ARTIST_FALLBACK_TRACKS[artist.id]);
        setPlayingTrackIndex(null);
        setIsPlayingModalAudio(false);
      } else {
        setArtistTracks([]);
      }
    } finally {
      setIsLoadingArtistTracks(false);
    }
  };

  const handlePlayModalTrack = (index: number) => {
    if (playingTrackIndex === index && isPlayingModalAudio) {
      if (modalAudioRef.current) modalAudioRef.current.pause();
      setIsPlayingModalAudio(false);
    } else {
      setPlayingTrackIndex(index);
      setIsPlayingModalAudio(true);
    }
  };

  useEffect(() => {
    if (modalAudioRef.current && playingTrackIndex !== null && artistTracks[playingTrackIndex]) {
      modalAudioRef.current.src = artistTracks[playingTrackIndex].previewUrl;
      if (isPlayingModalAudio) {
        modalAudioRef.current.play().catch(console.error);
      }
    }
  }, [playingTrackIndex, isPlayingModalAudio]);

  return (
      <main className="min-h-screen relative flex flex-col justify-between text-white font-sans overflow-x-hidden">
        {/* 1. 화사하고 밝은 미니멀 그라디언트 배경 레이어 */}
        <div className="fixed inset-0 z-0 pointer-events-none overflow-hidden select-none">
          <div
              className="w-full h-full bg-cover bg-center brightness-[0.95] contrast-[1.05] scale-105 transform-gpu"
              style={{ backgroundImage: "url('/images/bg-warm-gradient.jpg')" }}
          />
          {/* 화사하고 은은한 오버레이 */}
          <div className="absolute inset-0 bg-gradient-to-b from-black/30 via-transparent to-black/40" />
        </div>

        <audio
            ref={modalAudioRef}
            onEnded={() => {
              if (playingTrackIndex !== null && playingTrackIndex < artistTracks.length - 1) {
                setPlayingTrackIndex(playingTrackIndex + 1);
              } else {
                setIsPlayingModalAudio(false);
              }
            }}
        />

        {/* Header: 뽀얀 아이폰 액상 유리 느낌 (Unified White Liquid Glass) */}
        <header className="sticky top-0 z-40 bg-white/15 backdrop-blur-2xl border-b border-white/20 px-4 sm:px-6 py-2.5 sm:py-4 flex items-center min-h-[52px]">
          <div className="w-full relative flex items-center justify-between gap-2 sm:gap-4 my-auto">

            {/* Brand Logo (Far Left - 로그인 시 모바일에서는 공간 확보를 위해 숨김) */}
            <div className={`items-center cursor-pointer z-10 select-none my-auto ${currentUser ? 'hidden sm:flex' : 'flex'}`} onClick={() => setActiveTab('home')}>
              <span className="font-black text-base sm:text-lg tracking-tight text-white uppercase drop-shadow whitespace-nowrap">
                Moody
              </span>
            </div>

            {/* Navigation Tabs (Frosted Glass Pill Tabs - 로그인 유저 전용) */}
            {currentUser && (
              <nav className="sm:absolute sm:top-1/2 sm:-translate-y-1/2 sm:left-1/2 sm:-translate-x-1/2 z-10 flex items-center justify-start sm:justify-center gap-1 sm:gap-1.5 bg-white/15 p-1 sm:p-1.5 rounded-full border border-white/30 whitespace-nowrap select-none my-auto shrink-0">
                <button
                    onClick={() => setActiveTab('home')}
                    className={`px-2.5 sm:px-4 py-1.5 sm:py-2 rounded-full text-xs font-semibold flex items-center gap-1 sm:gap-1.5 transition-colors duration-200 shrink-0 ${
                        activeTab === 'home'
                            ? 'bg-white text-black font-bold shadow-md'
                            : 'text-white/80 hover:text-white hover:bg-white/10'
                    }`}
                >
                  <Home className="w-3.5 h-3.5 shrink-0" />
                  <span className="sm:hidden">홈</span>
                  <span className="hidden sm:inline">{currentUser?.nickname || '홈'}</span>
                </button>

                <button
                    onClick={() => setActiveTab('explore')}
                    className={`px-2.5 sm:px-4 py-1.5 sm:py-2 rounded-full text-xs font-semibold flex items-center gap-1 sm:gap-1.5 transition-colors duration-200 shrink-0 ${
                        activeTab === 'explore'
                            ? 'bg-white text-black font-bold shadow-md'
                            : 'text-white/80 hover:text-white hover:bg-white/10'
                    }`}
                >
                  <Compass className="w-3.5 h-3.5 shrink-0" />
                  <span>둘러보기</span>
                </button>

                <button
                    onClick={() => setActiveTab('library')}
                    className={`px-2.5 sm:px-4 py-1.5 sm:py-2 rounded-full text-xs font-semibold flex items-center gap-1 sm:gap-1.5 transition-colors duration-200 shrink-0 ${
                        activeTab === 'library'
                            ? 'bg-white text-black font-bold shadow-md'
                            : 'text-white/80 hover:text-white hover:bg-white/10'
                    }`}
                >
                  <Folder className="w-3.5 h-3.5 shrink-0" />
                  <span className="sm:hidden">보관함</span>
                  <span className="hidden sm:inline">내 플레이리스트</span>
                </button>

                <button
                    onClick={() => setActiveTab('group')}
                    className={`px-2.5 sm:px-4 py-1.5 sm:py-2 rounded-full text-xs font-semibold flex items-center gap-1 sm:gap-1.5 transition-colors duration-200 shrink-0 ${
                        activeTab === 'group'
                            ? 'bg-white text-black font-bold shadow-md'
                            : 'text-white/80 hover:text-white hover:bg-white/10'
                    }`}
                >
                  <Users className="w-3.5 h-3.5 shrink-0" />
                  <span className="sm:hidden">그룹</span>
                  <span className="hidden sm:inline">그룹 룸</span>
                </button>
              </nav>
            )}

            {/* User Auth / Logout Button (Far Right) */}
            <div className="z-10 flex items-center shrink-0 ml-auto sm:ml-0 my-auto">
              {currentUser ? (
                  <div className="flex items-center gap-1.5 sm:gap-2.5">
                    <div
                        onClick={() => {
                          setIsWarningNotice(false);
                          setIsNicknameModalOpen(true);
                        }}
                        className="flex items-center bg-white/20 hover:bg-white/35 cursor-pointer transition-all px-3 sm:px-3.5 py-1.5 sm:py-1.5 rounded-full border border-white/30 text-xs font-bold text-white active:scale-95 shrink-0"
                        title="별명 및 음악 취향 수정"
                    >
                      <span className="max-w-[55px] sm:max-w-none truncate">{currentUser.nickname}</span>
                    </div>
                    <button
                        onClick={handleLogout}
                        className="flex items-center justify-center p-1.5 sm:px-3.5 sm:py-2 text-xs font-black bg-white/20 text-white hover:bg-white/35 rounded-full border border-white/30 transition-colors shrink-0"
                        title="로그아웃"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline sm:ml-1">로그아웃</span>
                    </button>
                  </div>
              ) : null}
            </div>
          </div>
        </header>

        {/* Main Body */}
        <section className="flex-1 flex flex-col justify-center relative z-10 min-h-[calc(100vh-140px)]">
          {/* 로그인 상태 확인 중: 확인이 끝나기 전에는 activeTab 기본값과 실제
              로그인 여부가 어긋나 화면이 잘못 노출될 수 있어, 로딩 화면만 보여준다. */}
          {isAuthResolving ? (
              <div className="flex-1 flex flex-col items-center justify-center gap-3 min-h-[calc(100vh-140px)] select-none">
                <div className="w-8 h-8 rounded-full border-2 border-white/25 border-t-white animate-spin" />
                <p className="text-xs font-bold text-white/80">페이지 이동중입니다</p>
              </div>
          ) : !currentUser && activeTab === 'home' ? (
              <div className="w-full relative min-h-[calc(100vh-140px)] flex flex-col justify-between overflow-hidden py-4 sm:py-6 px-3 sm:px-6">
                {/* 2. 중앙 레이어: 미니멀 & 감각적인 턴테이블 액상 유리 CTA 버튼 */}
                <div className="relative z-10 max-w-4xl mx-auto text-center flex-1 flex flex-col items-center justify-center my-auto py-10 sm:py-24">
                  <button
                      onClick={() => setIsAuthModalOpen(true)}
                      className="group relative bg-white/15 hover:bg-white/25 backdrop-blur-2xl border border-white/35 text-white font-extrabold text-xs sm:text-lg py-3.5 sm:py-5 px-5 sm:px-14 rounded-full shadow-[0_15px_40px_rgba(0,0,0,0.5)] hover:scale-105 active:scale-95 transition-all duration-300 flex items-center justify-center gap-2.5 sm:gap-4 cursor-pointer break-keep select-none"
                  >
                    <div className="w-2 sm:w-2.5 h-2 sm:h-2.5 rounded-full bg-white animate-ping" />
                    <span className="tracking-tight">{timeGreeting}</span>
                    <ArrowRight className="w-4 h-4 sm:w-5 sm:h-5 text-white group-hover:translate-x-2 transition-transform duration-300" />
                  </button>
                </div>

                {/* 3. 하단 레이어: 스포티파이 스타일 popular artists 가로 슬라이드 레일 */}
                <div className="relative z-10 w-full max-w-6xl mx-auto pb-4 sm:pb-6 px-1 sm:px-6 mt-auto select-none">
                  <div className="flex items-center justify-between mb-2 sm:mb-3 px-2">
                    <div className="flex items-center gap-2.5">
                      <h2 className="text-sm sm:text-lg font-black text-white tracking-wide uppercase drop-shadow select-none">
                        인기 아티스트
                      </h2>
                    </div>
                  </div>

                  {/* 가로 슬라이더 레일 (좌측/우측 각각 Hover 시 개별 이동 버튼 표시) */}
                  <div className="relative w-full select-none">
                    {/* 좌측 영역 Hover 시에만 좌측 이동 버튼 표시 */}
                    <div className="absolute left-0 top-0 bottom-0 w-16 sm:w-24 z-20 pointer-events-none group/left-zone flex items-center justify-start pl-1">
                      <button
                          onClick={() => {
                            if (artistRailRef.current) {
                              artistRailRef.current.scrollBy({ left: -320, behavior: 'smooth' });
                            }
                          }}
                          aria-label="이전 아티스트"
                          className="pointer-events-auto w-8 h-8 sm:w-10 sm:h-10 rounded-full bg-black/80 hover:bg-black border border-white/30 flex items-center justify-center text-white shadow-2xl backdrop-blur-md opacity-0 group-hover/left-zone:opacity-100 transition-all duration-300 hover:scale-110 active:scale-95 cursor-pointer"
                      >
                        <ChevronLeft className="w-4 h-4 sm:w-5 sm:h-5 text-white" />
                      </button>
                    </div>

                    {/* 가로 수평 레일 Container (마우스 휠 + 드래그 스크롤 지원) */}
                    <div
                        ref={artistRailRef}
                        onWheel={handleWheel}
                        onMouseDown={handleMouseDown}
                        onMouseLeave={handleMouseLeave}
                        onMouseUp={handleMouseUp}
                        onMouseMove={handleMouseMove}
                        className="flex items-center gap-3 sm:gap-6 overflow-x-auto py-2.5 sm:py-3 px-2 sm:px-6 scroll-smooth select-none cursor-grab active:cursor-grabbing [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
                    >
                      {popularArtists.map((artist) => (
                          <button
                              key={artist.id}
                              onClick={() => handleArtistClickWithCheck(artist)}
                              className="flex flex-col items-center gap-1.5 group/item p-1.5 sm:p-2 rounded-2xl hover:bg-white/15 transition-all border border-transparent hover:border-white/30 shrink-0 w-20 sm:w-28 text-center cursor-pointer select-none"
                          >
                            <div className="relative w-14 h-14 sm:w-20 sm:h-20 rounded-full overflow-hidden border-2 border-white/40 group-hover/item:border-white shadow-lg transition-all group-hover/item:scale-105 shrink-0 select-none">
                              <img
                                  src={artist.avatarUrl}
                                  alt={artist.name}
                                  draggable={false}
                                  onError={(e) => {
                                    (e.currentTarget as HTMLImageElement).src = DEFAULT_COVER_FALLBACK;
                                  }}
                                  className="w-full h-full object-cover select-none pointer-events-none"
                              />
                              <div className="absolute inset-0 bg-black/35 opacity-0 group-hover/item:opacity-100 transition-opacity flex items-center justify-center pointer-events-none">
                                <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-black text-white flex items-center justify-center shadow-lg transform translate-y-2 group-hover/item:translate-y-0 transition-transform text-xs">
                                  <Play className="w-3.5 h-3.5 sm:w-4 sm:h-4 fill-current ml-0.5" />
                                </div>
                              </div>
                            </div>
                            <span className="text-[11px] sm:text-sm font-bold text-white/90 group-hover/item:text-white truncate w-full break-keep drop-shadow select-none pointer-events-none">
                        {artist.name}
                      </span>
                          </button>
                      ))}
                    </div>

                    {/* 우측 영역 Hover 시에만 우측 이동 버튼 표시 */}
                    <div className="absolute right-0 top-0 bottom-0 w-16 sm:w-24 z-20 pointer-events-none group/right-zone flex items-center justify-end pr-1">
                      <button
                          onClick={() => {
                            if (artistRailRef.current) {
                              artistRailRef.current.scrollBy({ left: 320, behavior: 'smooth' });
                            }
                          }}
                          aria-label="다음 아티스트"
                          className="pointer-events-auto w-8 h-8 sm:w-10 sm:h-10 rounded-full bg-black/80 hover:bg-black border border-white/30 flex items-center justify-center text-white shadow-2xl backdrop-blur-md opacity-0 group-hover/right-zone:opacity-100 transition-all duration-300 hover:scale-110 active:scale-95 cursor-pointer"
                      >
                        <ChevronRight className="w-4 h-4 sm:w-5 sm:h-5 text-white" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
          ) : (
              <div className="flex-1 flex flex-col justify-center">
                <div className={activeTab === 'home' ? 'block' : 'hidden'}>
                    <RetroTurntable
                        ref={turntableRef}
                        currentUser={currentUser}
                        onOpenSearch={() => setIsSearchModalOpen(true)}
                        onSaveTrackToLibrary={(track) => {
                          setSaveModalTrack(track);
                          setIsSaveModalOpen(true);
                        }}
                        priorityTrack={priorityTrack}
                        previewTrack={searchPreviewTrack}
                        onNowPlayingChange={(track, playing, meta) => {
                          setNowPlayingTrack(track);
                          setIsHomeAudioPlaying(playing);
                          if (meta) setNowPlayingMeta(meta);
                          if (playing) setIsFloatingPlayerVisible(true);
                        }}
                    />
                </div>

                {activeTab === 'explore' && (
                    <ExploreView
                        currentUser={currentUser}
                        onPlayPlaylist={handlePlayPlaylist}
                        onPlayTrack={(track, sourceName) => {
                          turntableRef.current?.playCustomTrack(track, sourceName || '둘러보기');
                          setIsFloatingPlayerVisible(true);
                        }}
                        onPlayPlaylistTracks={(tracks, initialIndex, sourceName) => {
                          turntableRef.current?.playCustomPlaylist(tracks, initialIndex, sourceName || '둘러보기');
                          setIsFloatingPlayerVisible(true);
                        }}
                        onSaveTrackToLibrary={(track) => {
                          setSaveModalTrack(track);
                          setIsSaveModalOpen(true);
                        }}
                    />
                )}

                {activeTab === 'library' && (
                    <LibraryView
                        currentUser={currentUser}
                        onPlayPlaylist={handlePlayPlaylist}
                        onPlayTrack={(track, sourceName) => {
                          turntableRef.current?.playCustomTrack(track, sourceName || '내 플레이리스트');
                          setIsFloatingPlayerVisible(true);
                        }}
                        onPlayPlaylistTracks={(tracks, initialIndex, sourceName) => {
                          turntableRef.current?.playCustomPlaylist(tracks, initialIndex, sourceName || '내 플레이리스트');
                          setIsFloatingPlayerVisible(true);
                        }}
                    />
                )}

                {activeTab === 'group' && (
                  <GroupRoomView
                    currentUser={currentUser}
                    setIsAuthModalOpen={setIsAuthModalOpen}
                    groupAudioRef={groupAudioRef}
                    handleGroupTrackEnded={handleGroupTrackEnded}
                    inviteCodeInput={inviteCodeInput}
                    setInviteCodeInput={setInviteCodeInput}
                    handleJoinGroupByInput={handleJoinGroupByInput}
                    isJoiningGroupByInput={isJoiningGroupByInput}
                    groupOwnerOptions={groupOwnerOptions}
                    selectedGroupOwnerKey={selectedGroupOwnerKey}
                    setSelectedGroupOwnerKey={setSelectedGroupOwnerKey}
                    isLoadingGroupPlaylists={isLoadingGroupPlaylists}
                    groupPlaylists={groupPlaylists}
                    filteredGroupPlaylists={filteredGroupPlaylists}
                    expandedLibraryId={expandedLibraryId}
                    setExpandedLibraryId={setExpandedLibraryId}
                    groupPlayingPlaylistId={groupPlayingPlaylistId}
                    isGroupPlayingInline={isGroupPlayingInline}
                    groupRepeatMode={groupRepeatMode}
                    groupCurrentTrack={groupCurrentTrack}
                    handlePlayGroupPlaylistInline={handlePlayGroupPlaylistInline}
                    handleToggleGroupRepeat={handleToggleGroupRepeat}
                    handleCopyGroupInviteLink={handleCopyGroupInviteLink}
                    handlePlayGroupTrack={handlePlayGroupTrack}
                  />
                )}
              </div>
          )}
        </section>

        {/* 아티스트 인기곡 실시간 청취 & 플레이리스트 모달 */}
        <ArtistHeaderModal
          selectedArtist={selectedArtist}
          onClose={() => {
            setSelectedArtist(null);
            if (modalAudioRef.current) modalAudioRef.current.pause();
            setIsPlayingModalAudio(false);
          }}
          isLoadingArtistTracks={isLoadingArtistTracks}
          artistTracks={artistTracks}
          playingTrackIndex={playingTrackIndex}
          isPlayingModalAudio={isPlayingModalAudio}
          onPlayTrack={handlePlayModalTrack}
        />

        {/* Social Auth Modal */}
        <SocialAuthModal
            isOpen={isAuthModalOpen}
            onClose={() => setIsAuthModalOpen(false)}
            onSuccess={(user) => {
              setCurrentUser(user);
              setIsAuthModalOpen(false);
              checkUserNeedsNickname(user, true);
            }}
        />

        {/* Nickname / Music Keyword Setup & Edit Modal */}
        <NicknameSetupModal
            isOpen={isNicknameModalOpen}
            onClose={() => setIsNicknameModalOpen(false)}
            isMandatory={
                isWarningNotice ||
                !currentUser?.nickname ||
                currentUser.nickname.startsWith('네이버') ||
                currentUser.nickname.startsWith('카카오') ||
                currentUser.nickname === 'Moody 리스너'
            }
            warningNotice={isWarningNotice}
            currentProfile={currentUser}
            onSuccess={(updatedUser) => {
              setCurrentUser(updatedUser);
              setIsWarningNotice(false);
              setIsNicknameModalOpen(false);
              // 초대링크로 들어온 신규 유저는 로그인 직후가 아니라 닉네임 설정을
              // 마친 이 시점에 그룹 참여가 처리돼야 한다 (localStorage에 대기 코드가
              // 없으면 processPendingGroupInvite가 즉시 조용히 return 하므로 항상 호출해도 안전).
              if (updatedUser?.id) {
                processPendingGroupInvite(updatedUser.id);
              }
            }}
        />

        {/* Global Notice Modal */}
        <Modal
            isOpen={!!globalNoticeModal}
            onClose={() => setGlobalNoticeModal(null)}
            title={globalNoticeModal?.title || ''}
            description={globalNoticeModal?.description || ''}
            confirmText="확인"
            onConfirm={() => setGlobalNoticeModal(null)}
        />

        {/* Draggable Music Search Modal */}
        <DraggableSearchModal
            isOpen={isSearchModalOpen}
            onClose={() => setIsSearchModalOpen(false)}
            onPriorityPlay={(track) => {
              setSearchPreviewTrack(track);
              setActiveTab('home');
            }}
            onSaveToLibrary={(track) => {
              setSaveModalTrack(track);
              setIsSaveModalOpen(true);
            }}
            nowPlayingTrackId={activeTab === 'home' ? (nowPlayingTrack?.id ?? null) : null}
            isNowPlaying={activeTab === 'home' && isHomeAudioPlaying}
            onTogglePlayPause={() => turntableRef.current?.togglePlay()}
        />

        {/* Save To Library Modal */}
        <SaveToLibraryModal
            isOpen={isSaveModalOpen}
            onClose={() => {
              setIsSaveModalOpen(false);
              setSaveModalTrack(null);
            }}
            track={saveModalTrack}
            currentUser={currentUser}
            // SaveToLibraryModal이 저장 성공 시 내부적으로 자체 성공 배너
            // (Sparkles + successMessage)를 1.2초간 띄운 뒤 스스로 닫히기 때문에,
            // 여기서 또 globalNoticeModal을 띄우면 "보관함 저장 완료" 알림이
            // 연달아 2번 뜨는 문제가 있었음. 모달 안에서 이미 완료 안내를
            // 보여주므로 바깥쪽 팝업은 제거함 (필요 시 로깅 등 부가 동작만 유지).
            onSaved={(title, visibility, category) => {
              // 필요하다면 여기서 로깅/상태 갱신 등만 수행하고,
              // 별도의 안내 모달은 띄우지 않는다.
            }}
        />

        {/* Floating Music Search Icon Button (로그인 유저 전용) */}
        {currentUser && (
          <button
              onClick={() => setIsSearchModalOpen(true)}
              className={`fixed ${nowPlayingTrack && (activeTab !== 'home' || !isHomeAudioPlaying) && isFloatingPlayerVisible ? 'bottom-20' : 'bottom-6'} right-6 z-40 p-3.5 bg-black hover:bg-black/80 text-white rounded-full border border-white/40 shadow-[0_10px_30px_rgba(0,0,0,0.6)] active:scale-95 transition-all cursor-pointer flex items-center gap-2 font-black text-xs group`}
              title="플로팅 음원 검색"
          >
            <Search className="w-5 h-5 group-hover:rotate-12 transition-transform" />
            <span className="hidden sm:inline">음원 검색</span>
          </button>
        )}

        {/* iPhone Liquid Glass White Mode - Global Floating Mini Player Bar */}
        {nowPlayingTrack && (activeTab !== 'home' || !isHomeAudioPlaying) && isFloatingPlayerVisible && (
          <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 w-[92%] max-w-md bg-white/15 backdrop-blur-2xl border border-white/30 text-white shadow-[0_20px_50px_rgba(0,0,0,0.5)] rounded-2xl p-2.5 sm:p-3 flex items-center justify-between gap-3 animate-in fade-in slide-in-from-bottom-5 duration-300 select-none">
            {/* 1. 앨범 커버 & 회전 디스크 애니메이션 */}
            <div
              onClick={() => setActiveTab('home')}
              className="flex items-center gap-2.5 flex-1 min-w-0 cursor-pointer group"
              title="홈 턴테이블로 이동하기"
            >
              <div className="relative w-10 h-10 rounded-xl overflow-hidden shadow-md shrink-0 border border-white/30 bg-black/40">
                <img
                  src={nowPlayingTrack.albumCoverUrl || DEFAULT_COVER_FALLBACK}
                  alt={nowPlayingTrack.title}
                  className={`w-full h-full object-cover transition-transform duration-500 ${isHomeAudioPlaying ? 'scale-105' : 'scale-100'}`}
                />
                {isHomeAudioPlaying && (
                  <div className="absolute inset-0 bg-black/30 flex items-center justify-center">
                    <Disc className="w-5 h-5 text-teal-300 animate-spin" style={{ animationDuration: '4s' }} />
                  </div>
                )}
              </div>

              {/* 2. 곡명 & 아티스트명 & 출처 뱃지 */}
              <div className="flex flex-col min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="font-extrabold text-xs text-white truncate max-w-[120px] sm:max-w-[160px] group-hover:text-teal-200 transition-colors">
                    {nowPlayingTrack.title}
                  </span>
                  {nowPlayingMeta && (
                    <span className="text-[9px] font-bold px-2 py-0.5 rounded-full bg-teal-500/25 text-teal-200 border border-teal-400/35 shrink-0 shadow-xs">
                      {nowPlayingMeta.sourceName}
                    </span>
                  )}
                </div>
                <span className="text-[10px] text-white/70 truncate max-w-[140px] sm:max-w-[180px]">
                  {nowPlayingTrack.artist}
                </span>
              </div>
            </div>

            {/* 3. 컨트롤 버튼들 (재생/일시정지, 다음곡, 표정재측정 제안, 그만듣기 X) */}
            <div className="flex items-center gap-1.5 shrink-0">
              {/* 표정 다시 측정 제안 버튼 */}
              <button
                onClick={() => {
                  setActiveTab('home');
                  setTimeout(() => {
                    turntableRef.current?.openViewfinder();
                  }, 150);
                }}
                className="p-1.5 rounded-full bg-teal-400/20 hover:bg-teal-400/30 text-teal-200 border border-teal-300/40 transition-all cursor-pointer shadow-xs active:scale-95"
                title="Moody에게 새로운 표정 알려주기"
              >
                <Sparkles className="w-3.5 h-3.5" />
              </button>

              {/* 재생 / 일시정지 */}
              <button
                onClick={() => turntableRef.current?.togglePlay()}
                className="w-8 h-8 rounded-full bg-white text-black hover:bg-white/90 flex items-center justify-center font-bold shadow-md transition-all cursor-pointer active:scale-95"
                title={isHomeAudioPlaying ? '일시정지' : '재생'}
              >
                {isHomeAudioPlaying ? (
                  <Pause className="w-4 h-4 fill-current" />
                ) : (
                  <Play className="w-4 h-4 fill-current ml-0.5" />
                )}
              </button>

              {/* 다음 곡 */}
              <button
                onClick={() => turntableRef.current?.nextTrack()}
                className="p-2 rounded-full hover:bg-white/20 text-white/85 hover:text-white transition-all cursor-pointer active:scale-95"
                title="다음 곡"
              >
                <SkipForward className="w-4 h-4" />
              </button>

              {/* 닫기 / 그만듣기 (X) */}
              <button
                onClick={() => {
                  turntableRef.current?.pause();
                  setIsFloatingPlayerVisible(false);
                }}
                className="p-1.5 rounded-full hover:bg-red-500/30 text-white/60 hover:text-red-200 transition-all cursor-pointer active:scale-95"
                title="그만듣기 (재생 종료)"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Footer: 뽀얀 아이폰 액상 유리 느낌 */}
        <footer className="relative z-30 bg-white/15 backdrop-blur-2xl border-t border-white/30 py-6 text-center text-xs text-white/80 font-mono shadow-[0_-8px_32px_0_rgba(0,0,0,0.25)]">
          <p>© 2026 Moody</p>
        </footer>
      </main>
  );
}
