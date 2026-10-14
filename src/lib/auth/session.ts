import crypto from 'crypto';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';

function getSessionSecret(): string {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error('SESSION_SECRET 환경 변수가 설정되지 않았거나 32자 미만입니다. 최소 32자 이상의 안전한 비밀키를 설정해 주세요.');
  }
  return secret;
}

/**
 * 지정된 만료 시간(ttlMs)을 포함하여 HMAC-SHA256 서명된 토큰을 생성합니다.
 * 페이로드 포맷: `${value}|${expiresAt}`
 * 반환 포맷: `${payload}.${signature}`
 */
export function signToken(value: string, ttlMs: number): string {
  const expiresAt = Date.now() + ttlMs;
  const payload = `${value}|${expiresAt}`;
  const hmac = crypto.createHmac('sha256', getSessionSecret()).update(payload).digest('hex');
  return `${payload}.${hmac}`;
}

/**
 * 서명된 토큰의 유효성 및 만료 시각을 검증하고 원본 value를 반환합니다.
 * 변조되었거나, 형식이 올바르지 않거나, 만료 시각이 지났으면 null을 반환합니다.
 */
export function verifyToken(token: string | null | undefined): string | null {
  if (!token || typeof token !== 'string') return null;
  const lastDotIndex = token.lastIndexOf('.');
  if (lastDotIndex === -1) return null;

  const payload = token.substring(0, lastDotIndex);
  const signature = token.substring(lastDotIndex + 1);

  try {
    const expectedHmac = crypto.createHmac('sha256', getSessionSecret()).update(payload).digest('hex');
    const sigBuffer = Buffer.from(signature);
    const expBuffer = Buffer.from(expectedHmac);

    if (sigBuffer.length !== expBuffer.length) {
      return null;
    }

    if (!crypto.timingSafeEqual(sigBuffer, expBuffer)) {
      return null;
    }

    const pipeIndex = payload.lastIndexOf('|');
    if (pipeIndex === -1) return null;

    const value = payload.substring(0, pipeIndex);
    const expiresAt = Number(payload.substring(pipeIndex + 1));

    if (isNaN(expiresAt) || Date.now() > expiresAt) {
      return null;
    }

    return value;
  } catch (err) {
    return null;
  }
}

/**
 * 서버 Route Handler 또는 Server Component에서
 * 요청의 mood_session 쿠키를 읽고 HMAC 서명 및 만료 시각을 검증하여 인증된 profile_id를 반환합니다.
 */
export function getSessionProfileId(): string | null {
  try {
    const cookieStore = cookies();
    const sessionCookie = cookieStore.get('mood_session')?.value;
    if (!sessionCookie) return null;
    return verifyToken(sessionCookie);
  } catch (e) {
    return null;
  }
}

/**
 * 서버 Route Handler에서 관리자 전용 mood_admin 쿠키를 읽고 유효성을 검증합니다.
 * 토큰 값이 'admin'이고 만료 시각이 지나지 않았을 때만 true를 반환합니다.
 */
export function verifyAdminSession(): boolean {
  try {
    const cookieStore = cookies();
    const adminCookie = cookieStore.get('mood_admin')?.value;
    if (!adminCookie) return false;
    const value = verifyToken(adminCookie);
    return value === 'admin';
  } catch (e) {
    return false;
  }
}

/**
 * 30일 유효한 httpOnly 세션 쿠키를 응답 헤더에 설정합니다.
 * 토큰 내부 만료 시각도 쿠키 maxAge(30일)와 정확히 일치시킵니다.
 */
export function setSessionCookie(response: NextResponse, profileId: string): void {
  const maxAgeSeconds = 30 * 24 * 60 * 60; // 30일 (초)
  const ttlMs = maxAgeSeconds * 1000;      // 30일 (밀리초)
  const signed = signToken(profileId, ttlMs);

  response.cookies.set('mood_session', signed, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: maxAgeSeconds,
  });
}

/**
 * 2시간 유효한 httpOnly 관리자 쿠키를 응답 헤더에 설정합니다.
 * 토큰 내부 만료 시각도 쿠키 maxAge(2시간)와 정확히 일치시킵니다.
 */
export function setAdminCookie(response: NextResponse): void {
  const maxAgeSeconds = 2 * 60 * 60; // 2시간 (초)
  const ttlMs = maxAgeSeconds * 1000; // 2시간 (밀리초)
  const signed = signToken('admin', ttlMs);

  response.cookies.set('mood_admin', signed, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: maxAgeSeconds,
  });
}

/**
 * 모든 인증 관련 쿠키를 응답에서 삭제합니다.
 */
export function clearAuthCookies(response: NextResponse): void {
  response.cookies.delete('mood_session');
  response.cookies.delete('mood_admin');
  response.cookies.delete('mood_oauth_profile_id');
}
