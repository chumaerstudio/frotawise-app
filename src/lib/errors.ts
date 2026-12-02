import type { AxiosError } from 'axios';

export type AppErrorKind =
  | 'BAD_REQUEST'
  | 'UNAUTHENTICATED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'VALIDATION'
  | 'RATE_LIMITED'
  | 'SERVER_ERROR'
  | 'UNAVAILABLE'
  | 'NETWORK_OR_TIMEOUT';

export interface ProblemDetails {
  type?: string;
  title: string;
  status: number;
  detail: string;
  code?: string;
  requestId?: string;
  fieldErrors?: Record<string, string[]>;
}

export class FrotaWiseApiError extends Error {
  public readonly kind: AppErrorKind;
  public readonly status: number | null;
  public readonly code: string;
  public readonly detail: string;
  public readonly requestId?: string;
  public readonly retryAfter?: number;
  public readonly fieldErrors?: Record<string, string[]>;

  constructor(params: {
    kind: AppErrorKind;
    status: number | null;
    code: string;
    title: string;
    detail: string;
    requestId?: string;
    retryAfter?: number;
    fieldErrors?: Record<string, string[]>;
  }) {
    super(params.detail || params.title);
    this.name = 'FrotaWiseApiError';
    this.kind = params.kind;
    this.status = params.status;
    this.code = params.code;
    this.detail = params.detail;
    this.requestId = params.requestId;
    this.retryAfter = params.retryAfter;
    this.fieldErrors = params.fieldErrors;
  }
}

export function mapStatusToErrorKind(status: number | null): AppErrorKind {
  switch (status) {
    case 400:
      return 'BAD_REQUEST';
    case 401:
      return 'UNAUTHENTICATED';
    case 403:
      return 'FORBIDDEN';
    case 404:
      return 'NOT_FOUND';
    case 409:
      return 'CONFLICT';
    case 422:
      return 'VALIDATION';
    case 429:
      return 'RATE_LIMITED';
    case 503:
      return 'UNAVAILABLE';
    default:
      return status && status >= 500 ? 'SERVER_ERROR' : 'NETWORK_OR_TIMEOUT';
  }
}

export function normalizeApiError(error: unknown): FrotaWiseApiError {
  if (error instanceof FrotaWiseApiError) {
    return error;
  }

  const axiosErr = error as AxiosError<ProblemDetails>;
  const status = axiosErr?.response?.status ?? null;
  const data = axiosErr?.response?.data;
  const kind = mapStatusToErrorKind(status);
  const rawRetry = (
    axiosErr?.response?.headers as Record<string, unknown> | undefined
  )?.['retry-after'];
  const retryAfter =
    typeof rawRetry === 'string' && /^\d+$/.test(rawRetry.trim())
      ? Number(rawRetry.trim())
      : typeof rawRetry === 'number' && Number.isFinite(rawRetry) && rawRetry > 0
        ? Math.ceil(rawRetry)
        : undefined;

  if (status === 409) {
    return new FrotaWiseApiError({
      kind: 'CONFLICT',
      status: 409,
      code: data?.code ?? 'CONFLICT_OPERATION',
      title: data?.title ?? 'Conflito de operação concorrente',
      detail:
        data?.detail ??
        'Outro operador já alterou este registro. Atualize os dados da tela antes de tentar novamente.',
      requestId: data?.requestId,
    });
  }

  if (status === null) {
    return new FrotaWiseApiError({
      kind: 'NETWORK_OR_TIMEOUT',
      status: null,
      code: 'NETWORK_FAILURE',
      title: 'Falha de comunicação',
      detail:
        'Servidor indisponível ou sem conexão de rede. Nenhum dado foi salvo.',
    });
  }

  return new FrotaWiseApiError({
    kind,
    status,
    code: data?.code ?? 'HTTP_' + String(status),
    title: data?.title ?? 'Erro ao processar operação',
    detail:
      data?.detail ??
      'A operação não pôde ser concluída pelo servidor. Verifique os dados e tente novamente.',
    requestId: data?.requestId,
    retryAfter,
    fieldErrors: data?.fieldErrors,
  });
}

export function formatRetryAfterWait(seconds?: number | null): string {
  if (!seconds || !Number.isFinite(seconds) || seconds <= 0) {
    return 'Aguarde antes de tentar novamente.';
  }
  if (seconds >= 60) {
    return `Aguarde cerca de ${Math.ceil(seconds / 60)} min para tentar novamente.`;
  }
  return `Aguarde ${Math.ceil(seconds)} s para tentar novamente.`;
}

/** Mensagens públicas: mantém validações úteis, sem mostrar infraestrutura ou respostas brutas. */
export function friendlyError(error: unknown, fallback = 'Não foi possível concluir a operação. Tente novamente.'): string {
  const apiError = normalizeApiError(error);
  if (apiError.status === 401) return 'Sua sessão expirou. Entre novamente.';
  if (apiError.status === 403) {
    if (
      apiError.code === 'VEHICLE_COMPANY_LIMIT_REACHED' ||
      apiError.code === 'VEHICLE_USER_LIMIT_REACHED' ||
      /^Limite de veículos (da empresa|deste acesso) excedido \(\d+\)\./.test(apiError.detail)
    ) {
      return apiError.detail;
    }
    return 'Você não tem permissão para realizar esta ação.';
  }
  if (apiError.status === 429) {
    return `Muitas tentativas em pouco tempo. ${formatRetryAfterWait(apiError.retryAfter)}`;
  }
  if (apiError.status === null || apiError.status >= 500) return 'Serviço temporariamente indisponível. Verifique sua conexão e tente novamente.';
  const detail = apiError.detail;
  if (typeof detail !== 'string') return 'Verifique os campos informados e tente novamente.';
  if (!detail || /\b(supabase|render|fastapi|backend|postgres(?:ql)?|bff|http\s*\d{3}|traceback|stack|sql|api|endpoint|token|database)\b/i.test(detail)) {
    return fallback;
  }
  return detail.length > 240 ? `${detail.slice(0, 237)}…` : detail;
}
