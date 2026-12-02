import { NextResponse } from 'next/server';
import { mapUserFromBackend } from '@/lib/server/user';
import {
  buildSignedBffHeaders,
  extractClientIp,
  forwardDiagnosticHeaders,
} from '@/lib/server/clientIp';
import { cookies } from 'next/headers';
import { getServerEnv } from '@/config/env';
import { SESSION_COOKIE_NAME } from '@/lib/server/auth';

export async function GET(request: Request) {
  const env = getServerEnv();
  const cookieStore = cookies();
  const sessionToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;

  if (!sessionToken) {
    return NextResponse.json(
      {
        type: 'about:blank',
        title: 'Não autenticado',
        status: 401,
        detail: 'Sessão ausente ou expirada.',
        code: 'UNAUTHENTICATED',
      },
      { status: 401, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  if (env.appMode === 'API') {
    try {
      const targetUrl = env.backendApiUrl + '/auth/me';
      const signedHeaders = buildSignedBffHeaders(
        'GET',
        targetUrl,
        extractClientIp(request)
      );
      const response = await fetch(targetUrl, {
        method: 'GET',
        headers: {
          Authorization: 'Bearer ' + sessionToken,
          Accept: 'application/json',
          ...signedHeaders,
        },
        cache: 'no-store',
        signal: AbortSignal.timeout(env.backendTimeoutMs),
      });

      if (!response.ok) {
        if (response.status === 401) {
          cookieStore.delete(SESSION_COOKIE_NAME);
        }
        const errPayload = await response.json().catch(() => ({
          title: 'Sessão inválida ou revogada',
          status: response.status,
          code: response.status === 401 ? 'SESSION_REVOKED' : 'FORBIDDEN',
        }));
        return NextResponse.json(errPayload, {
          status: response.status,
          headers: forwardDiagnosticHeaders(response.headers, {
            'Cache-Control': 'no-store',
          }),
        });
      }

      const user = mapUserFromBackend(await response.json());
      return NextResponse.json(
        { user },
        { status: 200, headers: { 'Cache-Control': 'no-store' } }
      );
    } catch {
      return NextResponse.json(
        {
          type: 'about:blank',
          title: 'Falha ao validar sessão',
          status: 503,
          detail: 'Servidor de identidade indisponível.',
          code: 'AUTH_UPSTREAM_UNAVAILABLE',
        },
        { status: 503, headers: { 'Cache-Control': 'no-store' } }
      );
    }
  }

  return NextResponse.json(
    { title: 'Modo DEMO requer adaptador explícito', status: 401 },
    { status: 401, headers: { 'Cache-Control': 'no-store' } }
  );
}
