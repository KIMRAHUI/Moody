import { supabase } from '../client';

/**
 * 프로필 ID로 mood_profiles 조회
 */
export async function fetchUserProfileById(profileId: string) {
  const { data, error } = await supabase
    .from('mood_profiles')
    .select('*')
    .eq('id', profileId)
    .single();

  if (error) return null;
  return data;
}

/**
 * 로그인 제공자(auth_provider) 기반 최신 프로필 조회
 */
export async function fetchLatestProfileByProvider(provider: string) {
  const { data, error } = await supabase
    .from('mood_profiles')
    .select('*')
    .eq('auth_provider', provider)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error || !data) return null;
  return data;
}

/**
 * 닉네임 중복 체크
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
 * 프로필 생성 또는 갱신
 */
export async function saveUserProfile(params: {
  id?: string;
  nickname: string;
  avatar_url?: string;
  auth_provider?: string;
  music_keywords?: string[];
}) {
  const { id, nickname, avatar_url, auth_provider, music_keywords } = params;
  const cleanNickname = nickname.trim();
  const keywords = music_keywords || [];

  const isUuid = !!id && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
  const targetId = isUuid ? id! : crypto.randomUUID();

  const { data: existing } = await supabase
    .from('mood_profiles')
    .select('id')
    .eq('id', targetId)
    .maybeSingle();

  if (existing) {
    const { data, error } = await supabase
      .from('mood_profiles')
      .update({
        nickname: cleanNickname,
        avatar_url: avatar_url || `https://api.dicebear.com/7.x/bottts/svg?seed=${encodeURIComponent(cleanNickname)}`,
        auth_provider: auth_provider || 'naver',
        music_keywords: keywords,
        nickname_status: 'COMPLETED',
      })
      .eq('id', targetId)
      .select()
      .single();

    if (error) {
      console.error('saveUserProfile UPDATE error:', error.message);
      return null;
    }
    return data;
  }

  const insertPayload: any = {
    id: targetId,
    nickname: cleanNickname,
    avatar_url: avatar_url || `https://api.dicebear.com/7.x/bottts/svg?seed=${encodeURIComponent(cleanNickname)}`,
    auth_provider: auth_provider || 'naver',
    music_keywords: keywords,
    nickname_status: 'COMPLETED',
  };

  const { data, error } = await supabase
    .from('mood_profiles')
    .insert([insertPayload])
    .select()
    .single();

  if (error) {
    console.error('saveUserProfile INSERT error:', error.message);
    delete insertPayload.id;
    const { data: autoData, error: autoErr } = await supabase
      .from('mood_profiles')
      .insert([insertPayload])
      .select()
      .single();

    if (autoErr) {
      console.error('saveUserProfile Fallback INSERT error:', autoErr.message);
      return null;
    }
    return autoData;
  }
  return data;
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
 * [관리자용] 전체 유저 프로필 목록 조회
 */
export async function fetchAllUserProfiles() {
  const { data, error } = await supabase
    .from('mood_profiles')
    .select('*')
    .order('id', { ascending: false });

  if (error || !data) return [];
  return data;
}
