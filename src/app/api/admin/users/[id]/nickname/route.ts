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
    const profileId = params.id;
    const body = await request.json();
    const newNickname = (body.newNickname || '').trim();

    if (!newNickname) {
      return NextResponse.json({ success: false, error: '새 닉네임을 입력해 주세요.' }, { status: 400 });
    }

    const { error } = await supabaseServer
      .from('mood_profiles')
      .update({
        nickname: newNickname,
        nickname_status: 'COMPLETED',
      })
      .eq('id', profileId);

    if (error) {
      console.error('[api/admin/users/[id]/nickname] update error:', error);
      return NextResponse.json({ success: false, error: '닉네임 강제 수정 실패' }, { status: 500 });
    }

    return NextResponse.json({ success: true, message: '닉네임이 수정되었습니다.' });
  } catch (err: any) {
    console.error('[api/admin/users/[id]/nickname] exception:', err);
    return NextResponse.json({ success: false, error: '서버 내부 오류' }, { status: 500 });
  }
}
