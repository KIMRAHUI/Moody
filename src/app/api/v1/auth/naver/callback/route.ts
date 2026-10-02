import { NextRequest, NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase/client';

export async function GET(request: NextRequest) {
  const requestUrl = new URL(request.url);
  const code = requestUrl.searchParams.get('code');
  const state = requestUrl.searchParams.get('state');

  if (!code) {
    return NextResponse.redirect(new URL('/', request.url));
  }

  try {
    const clientId = process.env.NEXT_PUBLIC_NAVER_CLIENT_ID || '';
    // 보안: NEXT_PUBLIC_ 접두사를 지우고 서버 전용 환경 변수만 사용
    const clientSecret = process.env.NAVER_CLIENT_SECRET || '';

    // 1. 인가 코드로 Naver access_token 요청
    let tokenUrl = `https://nid.naver.com/oauth2.0/token?grant_type=authorization_code&client_id=${clientId}&code=${code}&state=${state || ''}`;
    if (clientSecret) {
      tokenUrl += `&client_secret=${clientSecret}`;
    }

    const tokenRes = await fetch(tokenUrl, { method: 'GET' });
    const tokenData = await tokenRes.json();

    if (tokenData.access_token) {
      // 2. access_token으로 Naver 사용자 고유 회원번호(ID) 조회
      const userRes = await fetch('https://openapi.naver.com/v1/nid/me', {
        headers: {
          Authorization: `Bearer ${tokenData.access_token}`,
        },
      });
      const userData = await userRes.json();
      const naverUserId = userData?.response?.id;

      if (naverUserId) {
        // 3. Supabase DB에서 provider_user_id로 기존 프로필 조회
        const { data: existingProfile } = await supabase
          .from('mood_profiles')
          .select('*')
          .eq('auth_provider', 'naver')
          .eq('provider_user_id', String(naverUserId))
          .maybeSingle();

        let targetId = existingProfile?.id;

        if (!targetId) {
          // 신규 유저 생성: 닉네임 DB UNIQUE 제약 충돌 방지를 위해 난수 태그 부착
          const newId = crypto.randomUUID();
          const randomSuffix = Math.random().toString(36).substring(2, 6);
          const defaultNick = `네이버 리스너_${randomSuffix}`;

          // 보안: avatar seed에도 회원번호 대신 무작위 난수 사용
          const avatarSeed = crypto.randomUUID().substring(0, 8);

          const { data: newProfile } = await supabase
            .from('mood_profiles')
            .insert([
              {
                id: newId,
                nickname: defaultNick,
                auth_provider: 'naver',
                provider_user_id: String(naverUserId),
                avatar_url: `https://api.dicebear.com/7.x/bottts/svg?seed=naver_${avatarSeed}`,
                nickname_status: 'NORMAL',
              },
            ])
            .select()
            .single();

          targetId = newProfile?.id || newId;
        }

        // 보안: URL query parameter로 profile_id를 전달하지 않고, Secure Cookie에 담아 전달
        const response = NextResponse.redirect(new URL('/?login_provider=naver', request.url));
        response.cookies.set('mood_oauth_profile_id', targetId, {
          httpOnly: false,
          secure: process.env.NODE_ENV === 'production',
          sameSite: 'lax',
          path: '/',
          maxAge: 60 * 60 * 24 * 30, // 30일
        });

        return response;
      }
    }
  } catch (err) {
    console.error('Naver OAuth callback error:', err);
  }

  // 폴백 리다이렉트
  return NextResponse.redirect(new URL('/?login_provider=naver', request.url));
}
