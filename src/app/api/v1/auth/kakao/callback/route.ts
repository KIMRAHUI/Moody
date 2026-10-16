import { NextRequest, NextResponse } from 'next/server';
import { supabaseServer } from '@/lib/supabase/server';
import { setSessionCookie } from '@/lib/auth/session';

export async function GET(request: NextRequest) {
  const requestUrl = new URL(request.url);
  const code = requestUrl.searchParams.get('code');
  const origin = requestUrl.origin;

  if (!code) {
    return NextResponse.redirect(new URL('/', request.url));
  }

  try {
    const clientId = process.env.NEXT_PUBLIC_KAKAO_CLIENT_ID || '';
    const redirectUri = `${origin}/api/v1/auth/kakao/callback`;
    const clientSecret = process.env.KAKAO_CLIENT_SECRET || '';

    // 1. 인가 코드로 Kakao access_token 요청
    const params = new URLSearchParams({
      grant_type: 'authorization_code',
      client_id: clientId,
      redirect_uri: redirectUri,
      code: code,
    });
    if (clientSecret) {
      params.append('client_secret', clientSecret);
    }

    const tokenRes = await fetch('https://kauth.kakao.com/oauth/token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded;charset=utf-8',
      },
      body: params.toString(),
    });
    const tokenData = await tokenRes.json();

    // 진단용 로그: 토큰 교환 실패 사유 기록 (시크릿 값 자체는 남기지 않음)
    if (!tokenData.access_token) {
      console.error('[kakao-callback] token exchange failed', {
        status: tokenRes.status,
        error: tokenData?.error,
        errorCode: tokenData?.error_code,
        description: tokenData?.error_description,
        redirectUri,
        hasClientId: clientId.length > 0,
        hasSecret: clientSecret.length > 0,
      });
    }

    if (tokenData.access_token) {
      // 2. access_token으로 Kakao 사용자 고유 회원번호(ID) 조회
      const userRes = await fetch('https://kapi.kakao.com/v2/user/me', {
        headers: {
          Authorization: `Bearer ${tokenData.access_token}`,
        },
      });
      const userData = await userRes.json();
      const kakaoUserId = userData?.id;

      if (!kakaoUserId) {
        console.error('[kakao-callback] user lookup failed', {
          status: userRes.status,
          code: userData?.code,
          message: userData?.msg,
        });
      }

      if (kakaoUserId) {
        // 3. Supabase DB에서 provider_user_id로 기존 프로필 조회 (서버 전용 클라이언트 사용)
        const { data: existingProfile, error: selectError } = await supabaseServer
          .from('mood_profiles')
          .select('id, auth_provider, nickname')
          .eq('auth_provider', 'kakao')
          .eq('provider_user_id', String(kakaoUserId))
          .maybeSingle();

        if (selectError) {
          console.error('[kakao-callback] profile select failed', selectError.code, selectError.message);
        }

        let targetId = existingProfile?.id;

        if (!targetId) {
          // 신규 유저 생성
          const newId = crypto.randomUUID();
          const randomSuffix = Math.random().toString(36).substring(2, 6);
          const defaultNick = `카카오 리스너_${randomSuffix}`;
          const avatarSeed = crypto.randomUUID().substring(0, 8);

          const { data: newProfile, error: insertError } = await supabaseServer
            .from('mood_profiles')
            .insert([
              {
                id: newId,
                nickname: defaultNick,
                auth_provider: 'kakao',
                provider_user_id: String(kakaoUserId),
                avatar_url: `https://api.dicebear.com/7.x/bottts/svg?seed=kakao_${avatarSeed}`,
                nickname_status: 'NORMAL',
              },
            ])
            .select('id')
            .single();

          if (insertError || !newProfile) {
            console.error('[kakao-callback] profile insert failed', insertError?.code, insertError?.message);
          }

          targetId = newProfile?.id;
        }

        if (targetId) {
          const redirectUrl = new URL(`/?login_provider=kakao&profile_id=${targetId}`, request.url);
          const response = NextResponse.redirect(redirectUrl);

          // 1. 보안 인증용 서명된 httpOnly 세션 쿠키 발급 (30일, 권한 판단용)
          setSessionCookie(response, targetId);

          // 2. 화면 초기화용 임시 쿠키 (5분, 권한 판단에는 사용하지 않음)
          response.cookies.set('mood_oauth_profile_id', targetId, {
            httpOnly: false,
            secure: process.env.NODE_ENV === 'production',
            sameSite: 'lax',
            path: '/',
            maxAge: 60 * 5,
          });

          return response;
        }
      }
    }
  } catch (err) {
    console.error('Kakao OAuth callback error:', err);
  }

  // 계정 확인 실패 시 기존 인증 쿠키 삭제
  const failure = NextResponse.redirect(new URL('/?login_provider=kakao&login_error=1', request.url));
  failure.cookies.delete('mood_session');
  failure.cookies.delete('mood_oauth_profile_id');
  return failure;
}
