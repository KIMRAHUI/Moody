import { NextRequest, NextResponse } from 'next/server';
import { supabaseServer } from '@/lib/supabase/server';
import { verifyAdminSession } from '@/lib/auth/session';

interface Params {
  params: { id: string };
}

export async function POST(request: NextRequest, { params }: Params) {
  if (!verifyAdminSession()) {
    return NextResponse.json({ success: false, error: '관리자 인증이 유효하지 않습니다.' }, { status: 401 });
  }

  try {
    const reportId = params.id;
    const { actionType } = await request.json();

    const { data: report } = await supabaseServer
      .from('mood_playlist_reports')
      .select('*')
      .eq('id', reportId)
      .maybeSingle();

    if (!report) {
      return NextResponse.json({ success: false, error: '해당 신고 건을 찾을 수 없습니다.' }, { status: 404 });
    }

    if (actionType === 'DELETE' && report.reported_playlist_id) {
      await supabaseServer.from('mood_playlists').delete().eq('id', report.reported_playlist_id);
    } else if (actionType === 'WARNING_TITLE' && report.reported_playlist_id) {
      await supabaseServer
        .from('mood_playlists')
        .update({
          title_status: 'PENDING',
          warning_sent_at: new Date().toISOString(),
        })
        .eq('id', report.reported_playlist_id);
    } else if (actionType === 'WARNING_NICKNAME' && report.reported_profile_id) {
      await supabaseServer
        .from('mood_profiles')
        .update({
          nickname_status: 'PENDING',
          nickname_requested_at: new Date().toISOString(),
        })
        .eq('id', report.reported_profile_id);
    }

    const nextStatus = actionType === 'DISMISS' ? 'DISMISSED' : 'RESOLVED';
    await supabaseServer
      .from('mood_playlist_reports')
      .update({ status: nextStatus })
      .eq('id', reportId);

    return NextResponse.json({ success: true, status: nextStatus });
  } catch (err: any) {
    console.error('[api/admin/reports/[id]/process] exception:', err);
    return NextResponse.json({ success: false, error: '서버 내부 오류' }, { status: 500 });
  }
}
