import { NextRequest, NextResponse } from 'next/server';
import { setAdminCookie } from '@/lib/auth/session';

export async function POST(request: NextRequest) {
  try {
    const { pin } = await request.json();
    const adminPin = process.env.ADMIN_PIN;

    if (!adminPin) {
      return NextResponse.json(
        { success: false, error: '서버에 관리자 PIN 설정이 안 되어 있습니다.' },
        { status: 500 }
      );
    }

    if (pin && typeof pin === 'string' && pin.trim() === adminPin.trim()) {
      const response = NextResponse.json({ success: true });
      // 2시간 유효한 서명된 httpOnly 관리자 쿠키 발급
      setAdminCookie(response);
      return response;
    }

    return NextResponse.json(
      { success: false, error: '마스터 PIN 번호가 일치하지 않습니다.' },
      { status: 401 }
    );
  } catch (err) {
    return NextResponse.json(
      { success: false, error: '검증 처리 중 오류가 발생했습니다.' },
      { status: 400 }
    );
  }
}

