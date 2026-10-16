import { NextResponse } from 'next/server';
import { supabaseServer } from '@/lib/supabase/server';
import { verifyAdminSession } from '@/lib/auth/session';

export async function GET() {
  if (!verifyAdminSession()) {
    return NextResponse.json({ success: false, error: '관리자 인증이 유효하지 않습니다.' }, { status: 401 });
  }

  try {
    const { data: rawData, error } = await supabaseServer
      .from('mood_playlist_reports')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) {
      console.error('[api/admin/reports] fetch error:', error);
      return NextResponse.json({ success: false, error: '신고 목록 조회 실패' }, { status: 500 });
    }

    const reports = await Promise.all(
      (rawData || []).map(async (rep: any) => {
        let reporterNickname = '익명';
        let reportedProfileNickname = '익명';
        let reportedPlaylistTitle = '알 수 없음';

        if (rep.reporter_id) {
          const { data: p1 } = await supabaseServer
            .from('mood_profiles')
            .select('nickname')
            .eq('id', rep.reporter_id)
            .maybeSingle();
          if (p1?.nickname) reporterNickname = p1.nickname;
        }

        if (rep.reported_profile_id) {
          const { data: p2 } = await supabaseServer
            .from('mood_profiles')
            .select('nickname')
            .eq('id', rep.reported_profile_id)
            .maybeSingle();
          if (p2?.nickname) reportedProfileNickname = p2.nickname;
        }

        if (rep.reported_playlist_id) {
          const { data: pl } = await supabaseServer
            .from('mood_playlists')
            .select('title')
            .eq('id', rep.reported_playlist_id)
            .maybeSingle();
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

    return NextResponse.json({ success: true, reports });
  } catch (err: any) {
    console.error('[api/admin/reports] exception:', err);
    return NextResponse.json({ success: false, error: '서버 내부 오류' }, { status: 500 });
  }
}
