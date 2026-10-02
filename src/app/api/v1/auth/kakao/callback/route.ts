import { NextRequest, NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase/client';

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
        // 3. Supabase DB에서 provider_user_id로 기존 프로필 조회
        const { data: existingProfile, error: selectError } = await supabase
          .from('mood_profiles')
          .select('*')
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

          const { data: newProfile, error: insertError } = await supabase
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
            .select()
            .single();

          if (insertError || !newProfile) {
            console.error('[kakao-callback] profile insert failed', insertError?.code, insertError?.message);
          }

          // 저장에 실패하면 존재하지 않는 ID를 넘기지 않는다.
          targetId = newProfile?.id;
        }

        if (targetId) {
          // 로그인 직후 한 번만 쓰는 전달용 값: URL 파라미터 + 수명 5분짜리 쿠키
          const redirectUrl = new URL(`/?login_provider=kakao&profile_id=${targetId}`, request.url);
          const response = NextResponse.redirect(redirectUrl);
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

  // 계정을 확인하지 못한 경우: 이전 로그인의 쿠키가 남아 다른 계정으로 들어가지 않도록
  // 쿠키를 지우고, 클라이언트에 실패를 알린다.
  const failure = NextResponse.redirect(new URL('/?login_provider=kakao&login_error=1', request.url));
  failure.cookies.delete('mood_oauth_profile_id');
  return failure;
}
