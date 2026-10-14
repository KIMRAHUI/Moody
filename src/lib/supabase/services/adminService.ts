/**
 * [관리자용] 유저 별명 변경 요청 (서버 관리자 API 호출)
 */
export async function adminRequestNicknameChange(profileId: string): Promise<boolean> {
  try {
    const res = await fetch(`/api/admin/users/${profileId}/nickname-request`, {
      method: 'POST',
    });
    const json = await res.json();
    return res.ok && !!json.success;
  } catch (err) {
    console.error('adminRequestNicknameChange network error:', err);
    return false;
  }
}

/**
 * [관리자용] 유저 닉네임 강제 수정 (서버 관리자 API 호출)
 */
export async function adminUpdateNickname(profileId: string, newNickname: string): Promise<boolean> {
  try {
    const res = await fetch(`/api/admin/users/${profileId}/nickname`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ newNickname }),
    });
    const json = await res.json();
    return res.ok && !!json.success;
  } catch (err) {
    console.error('adminUpdateNickname network error:', err);
    return false;
  }
}

/**
 * [관리자용] 유저 프로필 삭제 (서버 관리자 API 호출)
 */
export async function adminDeleteProfile(profileId: string): Promise<boolean> {
  try {
    const res = await fetch(`/api/admin/users/${profileId}`, {
      method: 'DELETE',
    });
    const json = await res.json();
    return res.ok && !!json.success;
  } catch (err) {
    console.error('adminDeleteProfile network error:', err);
    return false;
  }
}

/**
 * 신고 저장 (서버 API 호출)
 */
export async function savePlaylistReport(params: {
  reporterId?: string;
  reportedPlaylistId: string;
  reportedProfileId?: string;
  reasonCategory: string;
  reasonDetail?: string;
}): Promise<boolean> {
  try {
    const res = await fetch(`/api/playlists/${params.reportedPlaylistId}/report`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    const json = await res.json();
    return res.ok && !!json.success;
  } catch (err) {
    console.error('savePlaylistReport network error:', err);
    return false;
  }
}

/**
 * [관리자용] 신고 목록 전체 조회 (서버 관리자 API 호출)
 */
export async function fetchPlaylistReports(): Promise<any[]> {
  try {
    const res = await fetch('/api/admin/reports', { method: 'GET' });
    const json = await res.json();
    if (!res.ok || !json.success) {
      console.error('fetchPlaylistReports API error:', json.error);
      return [];
    }
    return json.reports || [];
  } catch (err) {
    console.error('fetchPlaylistReports network error:', err);
    return [];
  }
}

/**
 * [관리자용] 플레이리스트 보관함 제목 변경 경고 전송 (서버 관리자 API 호출)
 */
export async function adminRequestPlaylistTitleChange(playlistId: string): Promise<boolean> {
  try {
    const res = await fetch(`/api/admin/playlists/${playlistId}/warn`, {
      method: 'POST',
    });
    const json = await res.json();
    return res.ok && !!json.success;
  } catch (err) {
    console.error('adminRequestPlaylistTitleChange network error:', err);
    return false;
  }
}

/**
 * [관리자용] 신고 건 조치 (서버 관리자 API 호출)
 */
export async function processPlaylistReport(
  reportId: string,
  actionType: 'DELETE' | 'WARNING_TITLE' | 'WARNING_NICKNAME' | 'DISMISS'
): Promise<boolean> {
  try {
    const res = await fetch(`/api/admin/reports/${reportId}/process`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ actionType }),
    });
    const json = await res.json();
    return res.ok && !!json.success;
  } catch (err) {
    console.error('processPlaylistReport network error:', err);
    return false;
  }
}
