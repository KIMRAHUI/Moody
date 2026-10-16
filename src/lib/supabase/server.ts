import { createClient, SupabaseClient } from '@supabase/supabase-js';

// 클라이언트 사이드(브라우저)에서 import 방지
if (typeof window !== 'undefined') {
  throw new Error('src/lib/supabase/server.ts는 서버 사이드 Route Handler 또는 Server Component에서만 import할 수 있습니다.');
}

let _supabaseServerInstance: SupabaseClient<any, any, any> | null = null;

function getSupabaseServerClient(): SupabaseClient<any, any, any> {
  if (_supabaseServerInstance) return _supabaseServerInstance;

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseServiceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl) {
    throw new Error('NEXT_PUBLIC_SUPABASE_URL 환경 변수가 설정되지 않았습니다.');
  }
  if (!supabaseServiceRoleKey) {
    throw new Error('SUPABASE_SERVICE_ROLE_KEY 환경 변수가 설정되지 않았습니다. 서버 사이드 작업을 위해 반드시 설정해 주세요.');
  }

  _supabaseServerInstance = createClient<any>(supabaseUrl, supabaseServiceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });

  return _supabaseServerInstance;
}

/**
 * 서버 전용 Supabase 클라이언트 (Service Role Key 사용)
 * placeholder 없이 런타임에 SUPABASE_SERVICE_ROLE_KEY 및 NEXT_PUBLIC_SUPABASE_URL을 검증하며,
 * 환경 변수가 설정되지 않은 경우 즉시 Error를 throw합니다.
 */
export const supabaseServer: SupabaseClient<any, any, any> = new Proxy({} as SupabaseClient<any, any, any>, {
  get(_target, prop) {
    const client = getSupabaseServerClient();
    const val = (client as any)[prop];
    return typeof val === 'function' ? val.bind(client) : val;
  },
});

