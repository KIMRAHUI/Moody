import { NextRequest, NextResponse } from 'next/server';
import { supabaseServer } from '@/lib/supabase/server';
import { getSessionProfileId } from '@/lib/auth/session';

interface Params {
  params: { id: string };
}

export async function POST(request: NextRequest, { params }: Params) {
  try {
    const sessionProfileId = getSessionProfileId();
    const reportedPlaylistId = params.id;
    const body = await request.json();
    const { reasonCategory, reasonDetail, reportedProfileId } = body;

    // 플레이리스트 정보 확인
    const { data: pl } = await supabaseServer
      .from('mood_playlists')
      .select('title, owner_id')
      .eq('id', reportedPlaylistId)
      .maybeSingle();

    const targetProfileId = reportedProfileId || pl?.owner_id || null;

    const payload = {
      reporter_id: sessionProfileId || null,
      reported_playlist_id: reportedPlaylistId,
      reported_profile_id: targetProfileId,
      reason_category: reasonCategory || '기타 사유',
      reason_detail: reasonDetail || '',
      status: 'PENDING',
    };

    const { error } = await supabaseServer.from('mood_playlist_reports').insert([payload]);

    if (error) {
      console.error('[api/playlists/[id]/report] insert error:', error);
      return NextResponse.json({ success: false, error: '신고 접수 실패' }, { status: 500 });
    }

    return NextResponse.json({ success: true, message: '신고가 접수되었습니다.' });
  } catch (err: any) {
    console.error('[api/playlists/[id]/report] exception:', err);
    return NextResponse.json({ success: false, error: '서버 내부 오류' }, { status: 500 });
  }
}
