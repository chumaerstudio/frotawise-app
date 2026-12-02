import { createHmac } from 'node:crypto';
import { isIP } from 'node:net';

/** Extrai o IP do cliente de cabeçalhos confiáveis da borda (Vercel/proxy) validando IPv4/IPv6. */
export function extractClientIp(request: Request): string | null {
  const candidates = [
    request.headers.get('x-vercel-forwarded-for')?.split(',')[0],
    request.headers.get('x-real-ip'),
    request.headers.get('x-forwarded-for')?.split(',')[0],
  ];
  for (const raw of candidates) {
    const ip = raw?.trim();
    if (ip && ip.length <= 64 && isIP(ip) !== 0) {
      return ip;
    }
  }
  return null;
}

/**
 * Gera cabeçalhos assinados com HMAC-SHA256 servidor-a-servidor (BFF -> FastAPI)
 * quando BFF_TRUST_SECRET estiver configurado no ambiente do servidor.
 */
export function buildSignedBffHeaders(
  method: string,
  targetUrl: string,
  clientIp: string | null
): Record<string, string> {
  const secret = process.env.BFF_TRUST_SECRET?.trim();
  if (!secret || !clientIp || isIP(clientIp) === 0) {
    return {};
  }
  let pathname: string;
  try {
    pathname = new URL(targetUrl).pathname;
  } catch {
    return {};
  }
  const ts = String(Math.floor(Date.now() / 1000));
  const sig = createHmac('sha256', secret)
    .update(`${ts}:${method.toUpperCase()}:${pathname}:${clientIp}`)
    .digest('hex');
  return {
    'X-FrotaWise-Client-IP': clientIp,
    'X-FrotaWise-Client-Ts': ts,
    'X-FrotaWise-Client-Sig': sig,
  };
}

/** Copia Retry-After (inteiro), X-Request-ID (UUID) e ETag validados da resposta do backend. */
export function forwardDiagnosticHeaders(
  upstreamHeaders: Headers,
  base: Record<string, string>
): Record<string, string> {
  const out = { ...base };
  const retryAfter = upstreamHeaders.get('retry-after')?.trim();
  if (retryAfter && /^\d+$/.test(retryAfter)) {
    out['Retry-After'] = retryAfter;
  }
  const requestId = upstreamHeaders.get('x-request-id')?.trim();
  if (requestId && /^[a-f\d-]{36}$/i.test(requestId)) {
    out['X-Request-ID'] = requestId;
  }
  const etag = upstreamHeaders.get('etag')?.trim();
  if (etag && /^(?:W\/)?"[^"\r\n]{1,128}"$/.test(etag)) {
    out['ETag'] = etag;
  }
  return out;
}
