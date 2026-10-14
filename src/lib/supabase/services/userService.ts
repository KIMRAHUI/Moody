import { supabase } from '../client';

// 브라우저에 소셜 회원번호(provider_user_id)가 절대 노출되지 않도록 공개 필드만 명시
const PUBLIC_PROFILE_FIELDS =
  'id, nickname, avatar_url, auth_provider, music_keywords, nickname_status, nickname_requested_at, created_at';

/**
 * 프로필 ID로 mood_profiles 조회 (소셜 회원번호 provider_user_id 제외)
 */
export async function fetchUserProfileById(profileId: string) {
  const { data, error } = await supabase
    .from('mood_profiles')
    .select(PUBLIC_PROFILE_FIELDS)
    .eq('id', profileId)
    .single();

  if (error) return null;
  return data;
}

/**
 * 로그인 제공자(auth_provider) 기반 최신 프로필 조회 (소셜 회원번호 provider_user_id 제외)
 */
export async function fetchLatestProfileByProvider(provider: string) {
  const { data, error } = await supabase
    .from('mood_profiles')
    .select(PUBLIC_PROFILE_FIELDS)
    .eq('auth_provider', provider)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error || !data) return null;
  return data;
}

/**
 * 닉네임 중복 체크 (조회)
 */
export async function checkNicknameAvailable(nickname: string, excludeProfileId?: string): Promise<boolean> {
  let query = supabase
    .from('mood_profiles')
    .select('id')
    .eq('nickname', nickname.trim());

  if (excludeProfileId) {
    query = query.neq('id', excludeProfileId);
  }

  const { data, error } = await query;
  if (error || !data) return true;
  return data.length === 0;
}

/**
 * 프로필 생성 또는 갱신 (서버 Route Handler /api/users/profile 호출)
 */
export async function saveUserProfile(params: {
  id?: string;
  nickname: string;
  avatar_url?: string;
  auth_provider?: string;
  music_keywords?: string[];
}) {
  try {
    const res = await fetch('/api/users/profile', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });

    const json = await res.json();
    if (!res.ok || !json.success) {
      console.error('saveUserProfile API error:', json.error);
      return null;
    }

    return json.profile;
  } catch (err) {
    console.error('saveUserProfile network error:', err);
    return null;
  }
}

/**
 * 사용자 닉네임 업데이트
 */
export async function updateUserNickname(profileId: string, newNickname: string): Promise<boolean> {
  const result = await saveUserProfile({
    id: profileId,
    nickname: newNickname,
  });
  return !!result;
}

/**
 * 프로필 생성/갱신 래퍼
 */
export async function createOrUpdateProfile(params: {
  id?: string;
  nickname: string;
  avatar_url?: string;
  auth_provider?: string;
}) {
  return saveUserProfile(params);
}

/**
 * [관리자용] 전체 유저 프로필 목록 조회 (관리자 전용 API 호출)
 */
export async function fetchAllUserProfiles() {
  try {
    const res = await fetch('/api/admin/users', { method: 'GET' });
    const json = await res.json();
    if (!res.ok || !json.success) {
      console.error('fetchAllUserProfiles API error:', json.error);
      return [];
    }
    return json.users || [];
  } catch (err) {
    console.error('fetchAllUserProfiles network error:', err);
    return [];
  }
}
