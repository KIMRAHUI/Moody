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
        // 3-1. Supabase DB에서 provider_user_id로 기존 프로필 1차 조회
        let { data: existingProfile, error: selectError } = await supabase
          .from('mood_profiles')
          .select('*')
          .eq('auth_provider', 'naver')
          .eq('provider_user_id', String(naverUserId))
          .maybeSingle();

        if (selectError) {
          console.error('[naver-callback] profile select failed', selectError.code, selectError.message);
        }

        // 3-2. provider_user_id가 아직 NULL로 비어있는 기존 프로필(예: memil)이 있다면 바인딩 갱신
        if (!existingProfile) {
          const { data: legacyProfile } = await supabase
            .from('mood_profiles')
            .select('*')
            .eq('auth_provider', 'naver')
            .is('provider_user_id', null)
            .order('created_at', { ascending: false })
            .limit(1)
            .maybeSingle();

          if (legacyProfile) {
            const { data: updatedProfile, error: updateError } = await supabase
              .from('mood_profiles')
              .update({ provider_user_id: String(naverUserId) })
              .eq('id', legacyProfile.id)
              .select()
              .single();

            if (updateError) {
              console.error('[naver-callback] legacy profile binding failed', updateError.message);
            } else if (updatedProfile) {
              existingProfile = updatedProfile;
            }
          }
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

          if (insertError) {
            console.error('[naver-callback] profile insert failed', insertError.code, insertError.message);
          }

          targetId = newProfile?.id || newId;
        }

        // 모바일 브라우저 쿠키 차단 방지: URL 파라미터 + 보안 쿠키 동시 전달
        const redirectUrl = new URL(`/?login_provider=naver&profile_id=${targetId}`, request.url);
        const response = NextResponse.redirect(redirectUrl);
        response.cookies.set('mood_oauth_profile_id', targetId, {
          httpOnly: false,
          secure: process.env.NODE_ENV === 'production',
          sameSite: 'lax',
          path: '/',
          maxAge: 60 * 60 * 24 * 30,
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
