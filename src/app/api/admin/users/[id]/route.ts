import { NextRequest, NextResponse } from 'next/server';
import { supabaseServer } from '@/lib/supabase/server';
import { verifyAdminSession } from '@/lib/auth/session';

interface Params {
  params: { id: string };
}

export async function DELETE(request: NextRequest, { params }: Params) {
  if (!verifyAdminSession()) {
    return NextResponse.json({ success: false, error: '관리자 인증이 유효하지 않습니다.' }, { status: 401 });
  }

  try {
    const profileId = params.id;
    if (!profileId) {
      return NextResponse.json({ success: false, error: '프로필 ID가 필요합니다.' }, { status: 400 });
    }

    const { error } = await supabaseServer
      .from('mood_profiles')
      .delete()
      .eq('id', profileId);

    if (error) {
      console.error('[api/admin/users/[id]] delete error:', error);
      return NextResponse.json({ success: false, error: '프로필 삭제 실패' }, { status: 500 });
    }

    return NextResponse.json({ success: true, message: '프로필이 삭제되었습니다.' });
  } catch (err: any) {
    console.error('[api/admin/users/[id]] DELETE exception:', err);
    return NextResponse.json({ success: false, error: '서버 내부 오류' }, { status: 500 });
  }
}
