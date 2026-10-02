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
        // 3. Supabase DB에서 provider_user_id로 기존 프로필 조회
        const { data: existingProfile, error: selectError } = await supabase
          .from('mood_profiles')
          .select('*')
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

          const { data: newProfile, error: insertError } = await supabase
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

          if (insertError || !newProfile) {
            console.error('[naver-callback] profile insert failed', insertError?.code, insertError?.message);
          }

          // 저장에 실패하면 존재하지 않는 ID를 넘기지 않는다.
          targetId = newProfile?.id;
        }

        if (targetId) {
          // 로그인 직후 한 번만 쓰는 전달용 값: URL 파라미터 + 수명 5분짜리 쿠키
          const redirectUrl = new URL(`/?login_provider=naver&profile_id=${targetId}`, request.url);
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
    console.error('Naver OAuth callback error:', err);
  }

  // 계정을 확인하지 못한 경우: 이전 로그인의 쿠키가 남아 다른 계정으로 들어가지 않도록
  // 쿠키를 지우고, 클라이언트에 실패를 알린다.
  const failure = NextResponse.redirect(new URL('/?login_provider=naver&login_error=1', request.url));
  failure.cookies.delete('mood_oauth_profile_id');
  return failure;
}
