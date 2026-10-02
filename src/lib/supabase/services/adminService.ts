import { supabase } from '../client';

function saveLocalReport(report: any) {
  if (typeof window === 'undefined') return;
  try {
    const existing = JSON.parse(localStorage.getItem('mood_playlist_reports_local') || '[]');
    existing.unshift(report);
    localStorage.setItem('mood_playlist_reports_local', JSON.stringify(existing));
  } catch (e) {
    console.error('saveLocalReport error:', e);
  }
}

function getLocalReports(): any[] {
  if (typeof window === 'undefined') return [];
  try {
    return JSON.parse(localStorage.getItem('mood_playlist_reports_local') || '[]');
  } catch (e) {
    return [];
  }
}

function updateLocalReportStatus(reportId: string, status: string) {
  if (typeof window === 'undefined') return;
  try {
    const existing = getLocalReports();
    const updated = existing.map((r: any) => (r.id === reportId ? { ...r, status } : r));
    localStorage.setItem('mood_playlist_reports_local', JSON.stringify(updated));
  } catch (e) {
    console.error('updateLocalReportStatus error:', e);
  }
}

/**
 * [관리자용] 유저 별명 변경 요청 (상태: PENDING 및 요청 시각 기록)
 */
export async function adminRequestNicknameChange(profileId: string): Promise<boolean> {
  const { error } = await supabase
    .from('mood_profiles')
    .update({
      nickname_status: 'PENDING',
      nickname_requested_at: new Date().toISOString(),
    })
    .eq('id', profileId);

  return !error;
}

/**
 * [관리자용] 유저 닉네임 강제 수정
 */
export async function adminUpdateNickname(profileId: string, newNickname: string): Promise<boolean> {
  const { error } = await supabase
    .from('mood_profiles')
    .update({
      nickname: newNickname.trim(),
      nickname_status: 'COMPLETED',
    })
    .eq('id', profileId);

  return !error;
}

/**
 * [관리자용] 유저 프로필 삭제
 */
export async function adminDeleteProfile(profileId: string): Promise<boolean> {
  const { error } = await supabase
    .from('mood_profiles')
    .delete()
    .eq('id', profileId);

  return !error;
}

/**
 * 신고 저장 (mood_playlist_reports)
 */
export async function savePlaylistReport(params: {
  reporterId: string;
  reportedPlaylistId: string;
  reportedProfileId?: string;
  reasonCategory: string;
  reasonDetail?: string;
}): Promise<boolean> {
  const { reporterId, reportedPlaylistId, reportedProfileId, reasonCategory, reasonDetail } = params;
  const isUuid = (val?: string) => !!val && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val);

  let targetProfileId = reportedProfileId;
  let playlistTitle = '알 수 없음';
  let reporterNickname = '익명';
  let reportedProfileNickname = '익명';

  try {
    if (isUuid(reportedPlaylistId)) {
      const { data: pl } = await supabase.from('mood_playlists').select('title, owner_id').eq('id', reportedPlaylistId).maybeSingle();
      if (pl) {
        if (pl.title) playlistTitle = pl.title;
        if (!targetProfileId && pl.owner_id) targetProfileId = pl.owner_id;
      }
    }
    if (isUuid(reporterId)) {
      const { data: p1 } = await supabase.from('mood_profiles').select('nickname').eq('id', reporterId).maybeSingle();
      if (p1?.nickname) reporterNickname = p1.nickname;
    }
    if (isUuid(targetProfileId)) {
      const { data: p2 } = await supabase.from('mood_profiles').select('nickname').eq('id', targetProfileId).maybeSingle();
      if (p2?.nickname) reportedProfileNickname = p2.nickname;
    }

    const payload: any = {
      reporter_id: isUuid(reporterId) ? reporterId : null,
      reported_playlist_id: reportedPlaylistId,
      reported_profile_id: isUuid(targetProfileId) ? targetProfileId : null,
      reason_category: reasonCategory || '기타 사유',
      reason_detail: reasonDetail || '',
      status: 'PENDING',
    };

    const { error } = await supabase.from('mood_playlist_reports').insert([payload]);

    if (error) {
      const fallbackPayload = {
        ...payload,
        reporter_id: null,
        reported_profile_id: null,
      };
      const { error: fbErr } = await supabase.from('mood_playlist_reports').insert([fallbackPayload]);
      if (fbErr) {
        saveLocalReport({
          id: crypto.randomUUID(),
          reporterId,
          reporterNickname,
          reportedPlaylistId,
          reportedPlaylistTitle: playlistTitle,
          reportedProfileId: targetProfileId,
          reportedProfileNickname,
          reasonCategory: reasonCategory || '기타 사유',
          reasonDetail: reasonDetail || '',
          status: 'PENDING',
          createdAt: new Date().toISOString(),
        });
      }
    }
  } catch (err) {
    saveLocalReport({
      id: crypto.randomUUID(),
      reporterId,
      reporterNickname,
      reportedPlaylistId,
      reportedPlaylistTitle: playlistTitle,
      reportedProfileId: targetProfileId,
      reportedProfileNickname,
      reasonCategory: reasonCategory || '기타 사유',
      reasonDetail: reasonDetail || '',
      status: 'PENDING',
      createdAt: new Date().toISOString(),
    });
  }

  return true;
}

/**
 * [관리자용] 신고 목록 전체 조회
 */
export async function fetchPlaylistReports(): Promise<any[]> {
  let dbReports: any[] = [];
  try {
    const { data: rawData } = await supabase
      .from('mood_playlist_reports')
      .select('*')
      .order('created_at', { ascending: false });

    if (rawData && rawData.length > 0) {
      dbReports = await Promise.all(
        rawData.map(async (rep: any) => {
          let reporterNickname = '익명';
          let reportedProfileNickname = '익명';
          let reportedPlaylistTitle = '알 수 없음';

          if (rep.reporter_id) {
            const { data: p1 } = await supabase.from('mood_profiles').select('nickname').eq('id', rep.reporter_id).maybeSingle();
            if (p1?.nickname) reporterNickname = p1.nickname;
          }
          if (rep.reported_profile_id) {
            const { data: p2 } = await supabase.from('mood_profiles').select('nickname').eq('id', rep.reported_profile_id).maybeSingle();
            if (p2?.nickname) reportedProfileNickname = p2.nickname;
          }
          if (rep.reported_playlist_id) {
            const { data: pl } = await supabase.from('mood_playlists').select('title').eq('id', rep.reported_playlist_id).maybeSingle();
            if (pl?.title) reportedPlaylistTitle = pl.title;
          }

          return {
            id: rep.id,
            reporterId: rep.reporter_id,
            reporterNickname,
            reportedPlaylistId: rep.reported_playlist_id,
            reportedPlaylistTitle,
            reportedProfileId: rep.reported_profile_id,
            reportedProfileNickname,
            reasonCategory: rep.reason_category,
            reasonDetail: rep.reason_detail,
            status: rep.status || 'PENDING',
            createdAt: rep.created_at,
          };
        })
      );
    }
  } catch (err) {
    console.warn('fetchPlaylistReports DB error, using local fallback:', err);
  }

  const localReports = getLocalReports();
  const dbReportIds = new Set(dbReports.map((r) => r.id));
  const uniqueLocal = localReports.filter((r: any) => !dbReportIds.has(r.id));

  return [...dbReports, ...uniqueLocal].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
}

/**
 * [관리자용] 플레이리스트 보관함 제목 변경 경고 전송
 */
export async function adminRequestPlaylistTitleChange(playlistId: string): Promise<boolean> {
  const { error } = await supabase
    .from('mood_playlists')
    .update({
      title_status: 'PENDING',
      warning_sent_at: new Date().toISOString(),
    })
    .eq('id', playlistId);

  return !error;
}

/**
 * [관리자용] 신고 건 조치
 */
export async function processPlaylistReport(
  reportId: string,
  actionType: 'DELETE' | 'WARNING_TITLE' | 'WARNING_NICKNAME' | 'DISMISS'
): Promise<boolean> {
  updateLocalReportStatus(reportId, actionType === 'DISMISS' ? 'DISMISSED' : 'RESOLVED');

  try {
    const { data: report } = await supabase
      .from('mood_playlist_reports')
      .select('*')
      .eq('id', reportId)
      .maybeSingle();

    if (report) {
      if (actionType === 'DELETE' && report.reported_playlist_id) {
        await supabase.from('mood_playlists').delete().eq('id', report.reported_playlist_id);
      } else if (actionType === 'WARNING_TITLE' && report.reported_playlist_id) {
        await adminRequestPlaylistTitleChange(report.reported_playlist_id);
      } else if (actionType === 'WARNING_NICKNAME' && report.reported_profile_id) {
        await adminRequestNicknameChange(report.reported_profile_id);
      }

      const nextStatus = actionType === 'DISMISS' ? 'DISMISSED' : 'RESOLVED';
      await supabase
        .from('mood_playlist_reports')
        .update({ status: nextStatus })
        .eq('id', reportId);
    }
  } catch (err) {
    console.warn('processPlaylistReport DB error, handled locally:', err);
  }

  return true;
}
