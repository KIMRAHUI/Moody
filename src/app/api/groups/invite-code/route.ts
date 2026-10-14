import { NextRequest, NextResponse } from 'next/server';
import { supabaseServer } from '@/lib/supabase/server';
import { getSessionProfileId } from '@/lib/auth/session';

export async function POST(request: NextRequest) {
  try {
    const sessionProfileId = getSessionProfileId();
    if (!sessionProfileId) {
      return NextResponse.json({ success: false, error: '로그인이 필요합니다.' }, { status: 401 });
    }

    const { playlistId } = await request.json();
    if (!playlistId) {
      return NextResponse.json({ success: false, error: '플레이리스트 ID가 필요합니다.' }, { status: 400 });
    }

    // 기존 초대 코드 확인
    const { data: existing } = await supabaseServer
      .from('mood_groups')
      .select('invite_code')
      .eq('playlist_id', playlistId)
      .maybeSingle();

    if (existing?.invite_code) {
      return NextResponse.json({ success: true, inviteCode: existing.invite_code });
    }

    // 신규 초대 코드 생성
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let inviteCode = '';
    for (let i = 0; i < 6; i++) {
      inviteCode += chars.charAt(Math.floor(Math.random() * chars.length));
    }

    const { data: newGroup, error: groupErr } = await supabaseServer
      .from('mood_groups')
      .insert([{ playlist_id: playlistId, invite_code: inviteCode, created_by: sessionProfileId }])
      .select('id, invite_code')
      .maybeSingle();

    if (groupErr || !newGroup) {
      console.error('[api/groups/invite-code] insert group error:', groupErr);
      return NextResponse.json({ success: false, error: '초대 코드 생성 실패' }, { status: 500 });
    }

    // 생성자를 멤버로 등록
    await supabaseServer
      .from('mood_group_members')
      .insert([{ group_id: newGroup.id, profile_id: sessionProfileId }]);

    return NextResponse.json({ success: true, inviteCode: newGroup.invite_code });
  } catch (err: any) {
    console.error('[api/groups/invite-code] exception:', err);
    return NextResponse.json({ success: false, error: '서버 내부 오류' }, { status: 500 });
  }
}
