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
    const playlistId = params.id;
    if (!playlistId) {
      return NextResponse.json({ success: false, error: '플레이리스트 ID가 필요합니다.' }, { status: 400 });
    }

    const { error } = await supabaseServer
      .from('mood_playlists')
      .update({
        title_status: 'PENDING',
        warning_sent_at: new Date().toISOString(),
      })
      .eq('id', playlistId);

    if (error) {
      console.error('[api/admin/playlists/[id]/warn] update error:', error);
      return NextResponse.json({ success: false, error: '경고 전송 실패' }, { status: 500 });
    }

    return NextResponse.json({ success: true, message: '플레이리스트 제목 변경 경고가 전송되었습니다.' });
  } catch (err: any) {
    console.error('[api/admin/playlists/[id]/warn] exception:', err);
    return NextResponse.json({ success: false, error: '서버 내부 오류' }, { status: 500 });
  }
}
