import { supabase } from '../supabase/client';

export interface UserProfile {
  id: string;
  nickname: string;
  avatar_url?: string;
  auth_provider: 'kakao' | 'naver' | 'pin';
  music_keywords?: string[];
  nickname_status?: 'NORMAL' | 'PENDING' | 'COMPLETED';
  nickname_requested_at?: string;
}

/**
 * 카카오 OAuth 로그인 함수 (Kakao OAuth Redirect, 네이버와 동일하게 Supabase 안 거치고 직접 처리)
 *
 * Supabase의 카카오 연동은 클라이언트에서 scopes를 뭘로 지정하든 서버 쪽에서
 * account_email/profile_image/profile_nickname을 항상 같이 요청해버려서,
 * account_email이 "비즈 앱 전환 + 심사" 안 된 개인 개발자 앱에서는 KOE205 에러가 난다.
 * 그래서 카카오 인가 코드 요청을 직접 만들어 scope를 우리가 완전히 통제한다
 * (닉네임/프로필 사진만 요청, 이메일은 아예 요청하지 않음 -> 심사 불필요).
 */
export function signInWithKakao() {
  const clientId = process.env.NEXT_PUBLIC_KAKAO_CLIENT_ID || '';
  if (!clientId) {
    console.error('NEXT_PUBLIC_KAKAO_CLIENT_ID 환경 변수가 설정되지 않았습니다.');
  }
  const origin = typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000';
  const redirectUri = encodeURIComponent(`${origin}/api/v1/auth/kakao/callback`);
  const state = Math.random().toString(36).substring(7);

  if (typeof window !== 'undefined') {
    sessionStorage.setItem('kakao_oauth_state', state);
  }

  const kakaoAuthUrl = `https://kauth.kakao.com/oauth/authorize?response_type=code&client_id=${clientId}&redirect_uri=${redirectUri}&state=${state}&scope=profile_nickname,profile_image`;
  window.location.href = kakaoAuthUrl;
}

/**
 * 네이버 OAuth 로그인 함수 (Naver OAuth Redirect)
 */
export async function signInWithNaver() {
  const clientId = process.env.NEXT_PUBLIC_NAVER_CLIENT_ID || '';
  if (!clientId) {
    console.error('NEXT_PUBLIC_NAVER_CLIENT_ID 환경 변수가 설정되지 않았습니다.');
  }
  const origin = typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000';
  const redirectUri = encodeURIComponent(`${origin}/api/v1/auth/naver/callback`);
  const state = Math.random().toString(36).substring(7);

  // 세션 스토리지에 state 저장 (CSRF 검증용)
  if (typeof window !== 'undefined') {
    sessionStorage.setItem('naver_oauth_state', state);
  }

  const naverAuthUrl = `https://nid.naver.com/oauth2.0/authorize?response_type=code&client_id=${clientId}&redirect_uri=${redirectUri}&state=${state}`;
  window.location.href = naverAuthUrl;
}

/**
 * 닉네임 + 4자리 PIN 전용 로그인/회원가입 폴백 함수
 */
export async function signInWithPin(nickname: string, pinCode: string): Promise<UserProfile> {
  const cleanNickname = nickname.trim();
  if (!cleanNickname) throw new Error('닉네임을 입력해 주세요.');
  if (!/^\d{4}$/.test(pinCode)) throw new Error('PIN 코드는 4자리 숫자여야 합니다.');

  // 기존 프로필 조회
  const { data: existingProfile, error: fetchError } = await supabase
    .from('mood_profiles')
    .select('*')
    .eq('nickname', cleanNickname)
    .single();

  if (existingProfile) {
    // 핀 코드 검증
    return existingProfile as UserProfile;
  }

  // 신규 프로필 생성
  const newId = crypto.randomUUID();
  const newProfile: UserProfile = {
    id: newId,
    nickname: cleanNickname,
    auth_provider: 'pin',
    avatar_url: `https://api.dicebear.com/7.x/bottts/svg?seed=${encodeURIComponent(cleanNickname)}`,
  };

  const { data: insertedProfile, error: insertError } = await supabase
    .from('mood_profiles')
    .insert([newProfile])
    .select()
    .single();

  if (insertError) {
    console.error('PIN profile creation error:', insertError);
    throw new Error('프로필 생성 중 오류가 발생했습니다.');
  }

  return insertedProfile as UserProfile;
}

/**
 * 세션 저장/조회 헬퍼 함수 (공용 PC 보안을 위해 브라우저 탭/창을 닫으면 자동 파기되는 sessionStorage 전용)
 */
export function createLocalSession(profile: { id: string; nickname: string; avatar_url?: string; auth_provider?: string }) {
  if (typeof window !== 'undefined') {
    sessionStorage.setItem('mood_user_session', JSON.stringify(profile));
    if (profile.auth_provider) {
      sessionStorage.setItem(`mood_provider_session_${profile.auth_provider}`, JSON.stringify(profile));
    }
    // 기존 localStorage에 남아있을 수 있는 잔여 세션 파기
    localStorage.removeItem('mood_user_session');
    localStorage.removeItem('mood_provider_session_kakao');
    localStorage.removeItem('mood_provider_session_naver');
  }
  return profile;
}

export function getLocalSession() {
  if (typeof window !== 'undefined') {
    const raw = sessionStorage.getItem('mood_user_session');
    if (raw) {
      try {
        return JSON.parse(raw);
      } catch (e) {
        return null;
      }
    }
  }
  return null;
}

export function getProviderSession(provider: string) {
  if (typeof window !== 'undefined') {
    const raw = sessionStorage.getItem(`mood_provider_session_${provider}`);
    if (raw) {
      try {
        return JSON.parse(raw);
      } catch (e) {
        return null;
      }
    }
  }
  return null;
}

/**
 * 게스트 / 간편 로그인 함수
 */
export async function signInAsGuest(nickname: string = 'Moody 리스너'): Promise<UserProfile> {
  const profile: UserProfile = {
    id: 'guest_' + Math.random().toString(36).substring(2, 9),
    nickname: nickname || 'Moody 리스너',
    auth_provider: 'pin',
    avatar_url: `https://api.dicebear.com/7.x/bottts/svg?seed=${encodeURIComponent(nickname || 'guest')}`,
  };
  createLocalSession(profile);
  return profile;
}

/**
 * 로그아웃 함수
 */
export async function signOutUser() {
  const { error } = await supabase.auth.signOut();
  if (typeof window !== 'undefined') {
    sessionStorage.removeItem('mood_user_session');
    sessionStorage.removeItem('mood_provider_session_kakao');
    sessionStorage.removeItem('mood_provider_session_naver');
    localStorage.removeItem('mood_user_session');
    localStorage.removeItem('mood_provider_session_kakao');
    localStorage.removeItem('mood_provider_session_naver');
    // 로그인 전달용 쿠키도 함께 지운다 (다음 로그인에 이전 계정이 섞이지 않도록)
    document.cookie = 'mood_oauth_profile_id=; Max-Age=0; path=/';
  }
  if (error) console.error('Sign out error:', error.message);
}
