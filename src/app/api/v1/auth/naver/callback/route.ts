import { NextRequest, NextResponse } from 'next/server';
import { supabaseServer } from '@/lib/supabase/server';
import { setSessionCookie } from '@/lib/auth/session';

export async function GET(request: NextRequest) {
  const requestUrl = new URL(request.url);
  const code = requestUrl.searchParams.get('code');
  const state = requestUrl.searchParams.get('state');

  if (!code) {
    return NextResponse.redirect(new URL('/', request.url));
  }

  try {
    const clientId = process.env.NEXT_PUBLIC_NAVER_CLIENT_ID || '';
    const clientSecret = process.env.NAVER_CLIENT_SECRET || '';

    // 1. 인가 코드로 Naver access_token 요청
    let tokenUrl = `https://nid.naver.com/oauth2.0/token?grant_type=authorization_code&client_id=${clientId}&code=${code}&state=${state || ''}`;
    if (clientSecret) {
      tokenUrl += `&client_secret=${clientSecret}`;
    }

    const tokenRes = await fetch(tokenUrl, { method: 'GET' });
    const tokenData = await tokenRes.json();

    // 진단용 로그: 토큰 교환 실패 사유 기록
    if (!tokenData.access_token) {
      console.error('[naver-callback] token exchange failed', {
        status: tokenRes.status,
        error: tokenData?.error,
        description: tokenData?.error_description,
        hasClientId: clientId.length > 0,
        hasSecret: clientSecret.length > 0,
        secretLength: clientSecret.length,
      });
    }

    if (tokenData.access_token) {
      // 2. access_token으로 Naver 사용자 고유 회원번호(ID) 조회
      const userRes = await fetch('https://openapi.naver.com/v1/nid/me', {
        headers: {
          Authorization: `Bearer ${tokenData.access_token}`,
        },
      });
      const userData = await userRes.json();
      const naverUserId = userData?.response?.id;

      if (!naverUserId) {
        console.error('[naver-callback] user lookup failed', {
          status: userRes.status,
          resultcode: userData?.resultcode,
          message: userData?.message,
        });
      }

      if (naverUserId) {
        // 3. Supabase DB에서 provider_user_id로 기존 프로필 조회 (서버 전용 클라이언트 사용)
        const { data: existingProfile, error: selectError } = await supabaseServer
          .from('mood_profiles')
          .select('id, auth_provider, nickname')
          .eq('auth_provider', 'naver')
          .eq('provider_user_id', String(naverUserId))
          .maybeSingle();

        if (selectError) {
          console.error('[naver-callback] profile select failed', selectError.code, selectError.message);
        }

        let targetId = existingProfile?.id;

        if (!targetId) {
          // 신규 유저 생성
          const newId = crypto.randomUUID();
          const randomSuffix = Math.random().toString(36).substring(2, 6);
          const defaultNick = `네이버 리스너_${randomSuffix}`;
          const avatarSeed = crypto.randomUUID().substring(0, 8);

          const { data: newProfile, error: insertError } = await supabaseServer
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
            .select('id')
            .single();

          if (insertError || !newProfile) {
            console.error('[naver-callback] profile insert failed', insertError?.code, insertError?.message);
          }

          targetId = newProfile?.id;
        }

        if (targetId) {
          const redirectUrl = new URL(`/?login_provider=naver&profile_id=${targetId}`, request.url);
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
    console.error('Naver OAuth callback error:', err);
  }

  // 계정 확인 실패 시 기존 인증 쿠키 삭제
  const failure = NextResponse.redirect(new URL('/?login_provider=naver&login_error=1', request.url));
  failure.cookies.delete('mood_session');
  failure.cookies.delete('mood_oauth_profile_id');
  return failure;
}
