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

export interface PydanticErrorItem {
  type?: string;
  loc?: (string | number)[];
  msg?: string;
  ctx?: Record<string, unknown>;
}

export interface ProblemDetails {
  type?: string;
  title?: string;
  status?: number;
  detail?: string | PydanticErrorItem[] | unknown;
  code?: string;
  requestId?: string;
  fieldErrors?: Record<string, string[] | string>;
  field_errors?: Record<string, string[] | string>;
}

export interface ParsedValidationPayload {
  fieldErrors: Record<string, string[]>;
  formErrors: string[];
  summary: string;
}

export interface ExtractedFormErrors {
  fieldErrors: Record<string, string>;
  formError: string | null;
  toastMessage: string;
}

const SENSITIVE_TEXT_PATTERN =
  /\b(supabase|render|fastapi|backend|postgres(?:ql)?|bff|http\s*\d{3}|traceback|stack\s*trace|stack|sql|sqlalchemy|asyncpg|psycopg|api|endpoint|token|database|secret|bearer\s+[a-z0-9._-]+|password\s*=|select\s+.+\s+from|insert\s+into|update\s+.+\s+set|delete\s+from|relation\s+"|constraint\s+")\b|File\s+"[^"]+",\s+line\s+\d+/i;

/** Rótulos em português alinhados aos campos exibidos na interface do ManagerWise. */
export const FIELD_LABELS: Record<string, string> = {
  placa: 'Placa',
  uf: 'UF',
  modelo: 'Modelo do veículo',
  categoria: 'Categoria',
  eixos: 'Quantidade de eixos',
  renavam: 'RENAVAM',
  chassi: 'Chassi/VIN',
  centroCustoId: 'Centro de Custo',
  kmAtual: 'Hodômetro atual',
  kmBase: 'KM base',
  status: 'Situação',
  fogo: 'Nº fogo',
  marca: 'Marca / modelo',
  medida: 'Medida',
  largura: 'Largura',
  aro: 'Aro',
  sulcoMm: 'Sulco (mm)',
  recapagens: 'Recapagens',
  kmInicial: 'KM inicial',
  kmFinal: 'KM final',
  localEstoque: 'Local no estoque',
  tipoBanda: 'Tipo de banda',
  targetAction: 'Operação',
  targetVehicleId: 'Veículo',
  targetSlotCode: 'Posição no chassi',
  hodometroInstalacaoKm: 'Hodômetro de instalação',
  hodometroRetiradaKm: 'Hodômetro de retirada',
  kmRodados: 'KM rodados',
  kmRodadosOrigem: 'KM rodados (origem)',
  kmRodadosDestino: 'KM rodados (destino)',
  kmVeiculo: 'KM do veículo',
  pneuOrigemId: 'Pneu de origem',
  pneuDestinoId: 'Pneu de destino',
  veiculoId: 'Veículo',
  osNumero: 'Nº da O.S.',
  tipo: 'Tipo',
  peca: 'Serviço / peça',
  km: 'Quilometragem',
  descricao: 'Descrição',
  fornecedor: 'Fornecedor',
  data: 'Data',
  valor: 'Valor',
  valorUnit: 'Valor unitário',
  valorOriginal: 'Valor',
  valorMensal: 'Valor mensal',
  litros: 'Litros',
  viagemId: 'Viagem',
  numero: 'Nº da viagem',
  origem: 'Origem',
  destino: 'Destino',
  obs: 'Observações',
  itens: 'Itens transportados',
  despesas: 'Despesas',
  quantidade: 'Quantidade',
  ait: 'Nº do AIT',
  motivo: 'Motivo da infração',
  motorista: 'Motorista',
  pontos: 'Pontos',
  tipoLancamento: 'Tipo de lançamento',
  multaOrigemId: 'Multa original',
  diaVencimento: 'Dia do vencimento',
  inicio: 'Mês de início',
  fim: 'Mês final',
  formaPagamento: 'Forma de pagamento',
  forma: 'Condição de pagamento',
  meioPagamento: 'Meio de pagamento',
  parcelas: 'Quantidade de parcelas',
  vencimento: 'Vencimento',
  planoPagamento: 'Plano de pagamento',
  pgParcelas: 'Quantidade de parcelas',
  pgVenc: 'Vencimento',
  nomeEmpresa: 'Nome da empresa',
  cnpj: 'CNPJ',
  logoUrl: 'Logo da empresa',
  kmEstocar: 'KM para estocar',
  kmRecapar: 'KM para recapar',
  kmSucatear: 'KM para sucatear',
  alertaProximidadeKm: 'Antecedência do alerta de pneus',
  alertaPneusKm: 'Antecedência do alerta de pneus',
  kmAlertaPreventiva: 'Antecedência do alerta de manutenção',
  alertaPreventivaKm: 'Antecedência do alerta de manutenção',
  km1: '1ª recapagem (km)',
  km2: '2ª recapagem (km)',
  km3: '3ª recapagem (km)',
  kmSucata: 'Sucata (km)',
  nome: 'Nome',
  email: 'E-mail',
  password: 'Senha',
  oldPassword: 'Senha atual',
  newPassword: 'Nova senha',
  confirmPassword: 'Confirmar nova senha',
  role: 'Perfil de acesso',
  ativo: 'Situação',
};

export function isSensitiveErrorMessage(text: string): boolean {
  if (!text) return false;
  return SENSITIVE_TEXT_PATTERN.test(text);
}

/** Converte snake_case em camelCase preservando índices numéricos e caminhos aninhados. */
export function toCamelFieldSegment(segment: string | number): string {
  if (typeof segment === 'number') return String(segment);
  const trimmed = segment.trim();
  if (!trimmed || /^\d+$/.test(trimmed)) return trimmed;
  return trimmed.replace(/_([a-z0-9])/gi, (_, ch: string) => ch.toUpperCase());
}

export function normalizeFieldPath(path: string | (string | number)[]): string {
  const parts = Array.isArray(path) ? [...path] : String(path).split('.');
  while (parts.length > 0 && ['body', 'query', 'path', 'header'].includes(String(parts[0]))) {
    parts.shift();
  }
  return parts
    .map((segment) => toCamelFieldSegment(segment))
    .filter((segment) => segment.length > 0)
    .join('.');
}

export function getFieldLabel(fieldPath: string): string {
  if (!fieldPath) return '';
  const normalized = normalizeFieldPath(fieldPath);
  const parts = normalized.split('.');
  const leaf = parts[parts.length - 1] || normalized;
  return FIELD_LABELS[normalized] || FIELD_LABELS[leaf] || leaf;
}

function stripPydanticPrefix(msg: string): string {
  let out = msg.trim();
  if (out.startsWith('Value error, ')) out = out.slice('Value error, '.length).trim();
  if (out.startsWith('Assertion failed, ')) out = out.slice('Assertion failed, '.length).trim();
  return out;
}

function ensurePeriod(msg: string): string {
  const trimmed = msg.trim();
  if (!trimmed) return '';
  return /[.!?…]$/.test(trimmed) ? trimmed : `${trimmed}.`;
}

function sanitizeUserMessage(msg: string, fallback: string): string {
  const trimmed = msg.trim();
  if (!trimmed || isSensitiveErrorMessage(trimmed)) return fallback;
  return trimmed.length > 240 ? `${trimmed.slice(0, 237)}…` : trimmed;
}

/** Traduz um erro Pydantic estruturado (ou mensagem em inglês) para português brasileiro claro. */
export function translateValidationMessage(
  err: PydanticErrorItem,
  fieldPath: string
): string {
  const errType = String(err.type ?? '');
  const rawMsg = stripPydanticPrefix(String(err.msg ?? ''));
  const ctx = (err.ctx && typeof err.ctx === 'object' ? err.ctx : {}) as Record<string, unknown>;
  const parts = fieldPath ? fieldPath.split('.') : [];
  const leaf = parts[parts.length - 1] || '';
  const label = getFieldLabel(fieldPath);

  // Mensagens customizadas do backend (ValueError) — normaliza e mantém português natural.
  if (errType === 'value_error' && rawMsg && !isSensitiveErrorMessage(rawMsg)) {
    if (
      leaf === 'renavam' &&
      (/dígito verificador/i.test(rawMsg) || /^renavam inválido\.?$/i.test(rawMsg))
    ) {
      return 'RENAVAM inválido. Confira o número informado no documento do veículo.';
    }
    return ensurePeriod(rawMsg);
  }

  // Mensagens de texto já em português (ex.: retornadas já traduzidas pelo backend).
  if (
    rawMsg &&
    !isSensitiveErrorMessage(rawMsg) &&
    !/^(field required|input should|string should|value should|extra inputs|unable to parse|none is not)/i.test(
      rawMsg
    ) &&
    (/[áéíóúâêôãõç]/i.test(rawMsg) ||
      /^(informe|selecione|renavam|chassi|o hodômetro|já existe|a capacidade|valor inválido|campo |preencha|use no máximo)/i.test(
        rawMsg
      ))
  ) {
    if (
      leaf === 'renavam' &&
      (/dígito verificador/i.test(rawMsg) || /^renavam inválido\.?$/i.test(rawMsg))
    ) {
      return 'RENAVAM inválido. Confira o número informado no documento do veículo.';
    }
    return ensurePeriod(rawMsg);
  }

  if (errType === 'missing' || /^field required$/i.test(rawMsg)) {
    if (leaf === 'placa') return 'Informe a placa do veículo.';
    if (leaf === 'categoria') return 'Selecione uma categoria de manutenção.';
    if (leaf === 'eixos') return 'Informe uma quantidade válida de eixos.';
    if (leaf === 'veiculoId') return 'Selecione um veículo.';
    if (leaf === 'km') return 'Informe a quilometragem.';
    return label ? `Informe o campo ${label}.` : 'Preencha este campo obrigatório.';
  }

  const minLen =
    ctx.min_length ??
    rawMsg.match(/at least (\d+) character/i)?.[1];
  if (errType === 'string_too_short' || /at least \d+ character/i.test(rawMsg)) {
    if (leaf === 'placa') return 'Informe uma placa válida (mínimo de 7 caracteres).';
    if (leaf === 'uf') return 'Informe uma UF válida com 2 letras.';
    if ((leaf === 'password' || leaf === 'newPassword') && minLen) {
      return `Informe uma senha com pelo menos ${minLen} caracteres.`;
    }
    if (Number(minLen) === 1) {
      if (leaf === 'categoria') return 'Selecione uma categoria.';
      return label ? `Informe o campo ${label}.` : 'Este campo é obrigatório.';
    }
    if (minLen) return `${label || 'Este campo'} deve conter pelo menos ${minLen} caracteres.`;
    return `Valor muito curto em ${label || 'campo'}.`;
  }

  const maxLen =
    ctx.max_length ??
    rawMsg.match(/at most (\d+) character/i)?.[1];
  if (errType === 'string_too_long' || /at most \d+ character/i.test(rawMsg)) {
    if (maxLen) return `${label || 'Este campo'} deve conter no máximo ${maxLen} caracteres.`;
    return `Valor excede o limite de caracteres em ${label || 'campo'}.`;
  }

  if (errType === 'string_pattern_mismatch' || /should match pattern/i.test(rawMsg)) {
    if (leaf === 'inicio' || leaf === 'fim') return 'Informe o mês no formato AAAA-MM.';
    return `Formato inválido em ${label || 'este campo'}.`;
  }

  if (
    ['int_parsing', 'int_type', 'int_from_float'].includes(errType) ||
    /valid integer/i.test(rawMsg)
  ) {
    if (leaf === 'eixos') return 'Informe uma quantidade válida de eixos.';
    return `Informe um número inteiro válido para ${label || 'este campo'}.`;
  }

  if (
    ['decimal_parsing', 'decimal_type', 'float_parsing', 'float_type'].includes(errType) ||
    /valid (number|decimal)/i.test(rawMsg)
  ) {
    return `Informe um valor numérico válido para ${label || 'este campo'}.`;
  }

  if (errType === 'decimal_max_digits') {
    return `Valor excede o limite de dígitos permitido em ${label || 'este campo'}.`;
  }

  if (errType === 'decimal_max_places') {
    const places = ctx.decimal_places;
    return places !== undefined
      ? `Use no máximo ${places} casas decimais em ${label || 'este campo'}.`
      : `Excesso de casas decimais em ${label || 'este campo'}.`;
  }

  const gt = ctx.gt ?? rawMsg.match(/greater than (\d+(?:\.\d+)?)/i)?.[1];
  if (errType === 'greater_than' || /should be greater than \d/i.test(rawMsg)) {
    if (leaf === 'km') return 'Informe o intervalo de quilometragem maior que zero.';
    if (['valor', 'valorMensal', 'valorUnit', 'valorOriginal'].includes(leaf)) {
      return 'Informe um valor maior que zero.';
    }
    if (['litros', 'quantidade'].includes(leaf)) {
      return 'Informe uma quantidade maior que zero.';
    }
    return gt !== undefined
      ? `${label || 'Este campo'} deve ser maior que ${gt}.`
      : 'Informe um valor maior que zero.';
  }

  const ge = ctx.ge ?? rawMsg.match(/greater than or equal to (\d+(?:\.\d+)?)/i)?.[1];
  if (errType === 'greater_than_equal' || /greater than or equal to/i.test(rawMsg)) {
    if (leaf === 'eixos') return 'Informe uma quantidade válida de eixos (entre 2 e 6).';
    if (Number(ge) === 0) return `${label || 'Este campo'} não pode ser negativo.`;
    return ge !== undefined
      ? `${label || 'Este campo'} deve ser no mínimo ${ge}.`
      : `Valor abaixo do mínimo permitido em ${label || 'este campo'}.`;
  }

  const le = ctx.le ?? rawMsg.match(/less than or equal to (\d+(?:\.\d+)?)/i)?.[1];
  if (errType === 'less_than_equal' || /less than or equal to/i.test(rawMsg)) {
    if (leaf === 'eixos') return 'Informe uma quantidade válida de eixos (entre 2 e 6).';
    if (leaf === 'diaVencimento') return 'O dia do vencimento deve estar entre 1 e 31.';
    if (leaf === 'parcelas' || leaf === 'pgParcelas') {
      return 'A quantidade de parcelas deve estar entre 1 e 48.';
    }
    return le !== undefined
      ? `${label || 'Este campo'} deve ser no máximo ${le}.`
      : `Valor acima do máximo permitido em ${label || 'este campo'}.`;
  }

  if (
    ['date_parsing', 'date_from_datetime_parsing', 'date_type'].includes(errType) ||
    /valid date/i.test(rawMsg)
  ) {
    return `Informe uma data válida em ${label || 'este campo'}.`;
  }

  if (['uuid_parsing', 'uuid_type'].includes(errType) || /valid uuid/i.test(rawMsg)) {
    if (leaf === 'centroCustoId') return 'Selecione um Centro de Custo válido.';
    if (leaf === 'veiculoId') return 'Selecione um veículo válido.';
    if (leaf === 'viagemId') return 'Selecione uma viagem válida.';
    return `Selecione uma opção válida em ${label || 'este campo'}.`;
  }

  if (errType === 'literal_error') {
    return `Selecione uma opção válida para ${label || 'este campo'}.`;
  }

  if (errType === 'extra_forbidden') {
    return 'Campo não permitido nesta operação.';
  }

  return label ? `Verifique o campo ${label}.` : 'Verifique os campos informados.';
}

/**
 * Normaliza `fieldErrors` / `field_errors` e `detail` (lista Pydantic ou string)
 * vindos da API em um formato unificado e seguro em pt-BR.
 */
export function parseValidationPayload(data: ProblemDetails | undefined): ParsedValidationPayload {
  const fieldErrors: Record<string, string[]> = {};
  const formErrors: string[] = [];

  const pushFieldError = (rawKey: string, message: string) => {
    const cleanMsg = sanitizeUserMessage(message, 'Verifique o valor informado.');
    const key = normalizeFieldPath(rawKey);
    if (!key || key === '_form' || key === 'root' || key === 'nonFieldErrors') {
      if (!formErrors.includes(cleanMsg)) formErrors.push(cleanMsg);
      return;
    }
    const bucket = fieldErrors[key] ?? (fieldErrors[key] = []);
    if (!bucket.includes(cleanMsg)) bucket.push(cleanMsg);
  };

  // 1. fieldErrors / field_errors explícitos
  const rawFieldMap = data?.fieldErrors ?? data?.field_errors;
  if (rawFieldMap && typeof rawFieldMap === 'object' && !Array.isArray(rawFieldMap)) {
    for (const [rawKey, value] of Object.entries(rawFieldMap)) {
      const list = Array.isArray(value) ? value : [value];
      for (const item of list) {
        if (typeof item === 'string' && item.trim()) {
          const key = normalizeFieldPath(rawKey);
          const translated = translateValidationMessage({ msg: item }, key);
          pushFieldError(key, translated);
        }
      }
    }
  }

  // 2. detail como lista estruturada do Pydantic (quando fieldErrors não cobriu tudo)
  if (Array.isArray(data?.detail)) {
    for (const item of data.detail) {
      if (!item || typeof item !== 'object') continue;
      const errObj = item as PydanticErrorItem;
      const key = Array.isArray(errObj.loc) ? normalizeFieldPath(errObj.loc) : '';
      const translated = translateValidationMessage(errObj, key);
      if (!key) {
        if (!formErrors.includes(translated)) formErrors.push(translated);
      } else {
        const existing = fieldErrors[key];
        if (!existing || existing.length === 0) {
          pushFieldError(key, translated);
        }
      }
    }
  } else if (typeof data?.detail === 'string' && data.detail.trim()) {
    const sanitized = sanitizeUserMessage(data.detail, '');
    if (sanitized && !formErrors.includes(sanitized)) {
      formErrors.push(sanitized);
    }
  }

  // 3. Resumo amigável (prioriza mensagem específica em vez de genérica)
  const fieldEntries = Object.entries(fieldErrors);
  let summary = '';
  if (fieldEntries.length === 1 && formErrors.length === 0) {
    summary = fieldEntries[0][1][0];
  } else if (fieldEntries.length > 1) {
    const labels = fieldEntries.map(([k]) => getFieldLabel(k));
    const uniqueLabels = Array.from(new Set(labels));
    summary = `Corrija os campos destacados: ${uniqueLabels.slice(0, 4).join(', ')}${
      uniqueLabels.length > 4 ? ' e outros' : ''
    }.`;
  } else if (formErrors.length > 0) {
    summary = formErrors[0];
  }

  return { fieldErrors, formErrors, summary };
}

export class FrotaWiseApiError extends Error {
  public readonly kind: AppErrorKind;
  public readonly status: number | null;
  public readonly code: string;
  public readonly detail: string;
  public readonly requestId?: string;
  public readonly retryAfter?: number;
  public readonly fieldErrors?: Record<string, string[]>;
  public readonly formErrors?: string[];
  public readonly details?: Record<string, unknown>;

  constructor(params: {
    kind: AppErrorKind;
    status: number | null;
    code: string;
    title: string;
    detail: string;
    requestId?: string;
    retryAfter?: number;
    fieldErrors?: Record<string, string[]>;
    formErrors?: string[];
    details?: Record<string, unknown>;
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
    this.formErrors = params.formErrors;
    this.details = params.details;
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

  const parsed = parseValidationPayload(data);
  const hasFieldErrors = Object.keys(parsed.fieldErrors).length > 0;
  const rawDetailObj =
    data?.detail && typeof data.detail === 'object' && !Array.isArray(data.detail)
      ? (data.detail as Record<string, unknown>)
      : undefined;
  const structuredDetails =
    rawDetailObj ?? (data && typeof data === 'object' ? (data as unknown as Record<string, unknown>) : undefined);
  const rawDetailStr =
    typeof data?.detail === 'string'
      ? data.detail
      : typeof rawDetailObj?.message === 'string'
        ? rawDetailObj.message
        : '';
  const detailCode = typeof rawDetailObj?.code === 'string' ? rawDetailObj.code : undefined;

  if (status === 409) {
    return new FrotaWiseApiError({
      kind: 'CONFLICT',
      status: 409,
      code: detailCode ?? data?.code ?? 'CONFLICT_OPERATION',
      title: data?.title ?? 'Conflito de operação',
      detail:
        parsed.summary ||
        rawDetailStr ||
        'Outro operador já alterou este registro. Atualize os dados da tela antes de tentar novamente.',
      requestId: data?.requestId,
      fieldErrors: hasFieldErrors ? parsed.fieldErrors : undefined,
      formErrors: parsed.formErrors.length ? parsed.formErrors : undefined,
      details: structuredDetails,
    });
  }

  if (status === 422) {
    return new FrotaWiseApiError({
      kind: 'VALIDATION',
      status: 422,
      code: detailCode ?? data?.code ?? 'VALIDATION_ERROR',
      title: data?.title ?? 'Dados inválidos',
      detail:
        parsed.summary ||
        rawDetailStr ||
        'Verifique os campos informados e tente novamente.',
      requestId: data?.requestId,
      retryAfter,
      fieldErrors: hasFieldErrors ? parsed.fieldErrors : undefined,
      formErrors: parsed.formErrors.length ? parsed.formErrors : undefined,
      details: structuredDetails,
    });
  }

  return new FrotaWiseApiError({
    kind,
    status,
    code: detailCode ?? data?.code ?? 'HTTP_' + String(status),
    title: data?.title ?? 'Erro ao processar operação',
    detail:
      parsed.summary ||
      rawDetailStr ||
      'A operação não pôde ser concluída pelo servidor. Verifique os dados e tente novamente.',
    requestId: data?.requestId,
    retryAfter,
    fieldErrors: hasFieldErrors ? parsed.fieldErrors : undefined,
    formErrors: parsed.formErrors.length ? parsed.formErrors : undefined,
    details: rawDetailObj,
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
export function friendlyError(
  error: unknown,
  fallback = 'Não foi possível concluir a operação. Tente novamente.'
): string {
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
  if (apiError.status === null || apiError.status >= 500) {
    return 'Serviço temporariamente indisponível. Verifique sua conexão e tente novamente.';
  }

  // Se houver erros de campo estruturados, retorna resumo claro em pt-BR.
  if (apiError.fieldErrors && Object.keys(apiError.fieldErrors).length > 0) {
    const entries = Object.entries(apiError.fieldErrors);
    if (entries.length === 1) {
      return sanitizeUserMessage(entries[0][1][0], 'Verifique os campos informados e tente novamente.');
    }
    const labels = Array.from(new Set(entries.map(([key]) => getFieldLabel(key))));
    return `Corrija os campos destacados: ${labels.slice(0, 4).join(', ')}${
      labels.length > 4 ? ' e outros' : ''
    }.`;
  }

  const detail = apiError.detail;
  if (typeof detail !== 'string') return 'Verifique os campos informados e tente novamente.';
  if (!detail || isSensitiveErrorMessage(detail)) {
    return fallback;
  }
  return detail.length > 240 ? `${detail.slice(0, 237)}…` : detail;
}

/**
 * Regras de associação segura entre erros de negócio em texto (HTTP 400/409/422)
 * e o campo correspondente, usadas somente quando o campo existe no formulário atual.
 */
const BUSINESS_ERROR_FIELD_HINTS: Array<{
  pattern: RegExp;
  fields: string[];
  message?: string;
}> = [
  {
    pattern: /hod[ôo]metro inferior ao atual/i,
    fields: ['km', 'kmAtual', 'kmVeiculo', 'kmVehicle', 'odometroKm'],
    message: 'O hodômetro não pode ser inferior ao último valor registrado.',
  },
  {
    pattern: /centro de custo (inv[áa]lido|inativo)|associar ve[íi]culo a um centro de custo inativo/i,
    fields: ['centroCustoId'],
  },
  {
    pattern: /e-?mail j[áa] cadastrado/i,
    fields: ['email'],
    message: 'Já existe um usuário cadastrado com este e-mail.',
  },
  {
    pattern: /senha atual incorreta/i,
    fields: ['oldPassword'],
  },
  {
    pattern: /placa duplicada|ve[íi]culo cadastrado com esta placa/i,
    fields: ['placa'],
  },
  {
    pattern: /renavam/i,
    fields: ['renavam'],
  },
  {
    pattern: /chassi/i,
    fields: ['chassi'],
  },
  {
    pattern: /nic (precisa referenciar|deve referenciar)/i,
    fields: ['multaOrigemId'],
  },
  {
    pattern: /km final n[ãa]o pode ser (menor|inferior)/i,
    fields: ['kmFinal', 'completionKm'],
  },
  {
    pattern: /km do abastecimento fora do intervalo da viagem/i,
    fields: ['km'],
  },
  {
    pattern: /viagem pertence a outro ve[íi]culo/i,
    fields: ['viagemId'],
  },
  {
    pattern: /m[êe]s final anterior ao in[íi]cio/i,
    fields: ['fim'],
  },
  {
    pattern: /tipobanda e fornecedor/i,
    fields: ['tipoBanda'],
    message: 'Informe o tipo de banda e o fornecedor da reforma.',
  },
  {
    pattern: /kmrodados/i,
    fields: ['kmFinal', 'kmRodados'],
    message: 'Informe a quilometragem da movimentação.',
  },
  {
    pattern: /pagamento [àa] vista deve ter uma parcela/i,
    fields: ['parcelas', 'pgParcelas'],
  },
];

/**
 * Extrai erros por campo (mapeando camelCase, snake_case, aninhados e aliases do formulário)
 * e erro geral de negócio para feedback visual inline + toast complementar.
 */
export function extractFormErrors(
  error: unknown,
  options?: {
    fieldAliases?: Record<string, string>;
    knownFields?: string[];
  }
): ExtractedFormErrors {
  const apiError = normalizeApiError(error);
  const toastMessage = friendlyError(apiError);
  const fieldErrors: Record<string, string> = {};
  let formError: string | null = null;

  const aliases: Record<string, string> = {};
  if (options?.fieldAliases) {
    for (const [k, v] of Object.entries(options.fieldAliases)) {
      aliases[normalizeFieldPath(k)] = v;
      aliases[k] = v;
    }
  }
  const knownSet = options?.knownFields ? new Set(options.knownFields) : null;

  const resolveFieldKey = (rawKey: string): string => {
    const normalized = normalizeFieldPath(rawKey);
    if (aliases[normalized]) return aliases[normalized];
    if (aliases[rawKey]) return aliases[rawKey];
    if (knownSet) {
      if (knownSet.has(normalized)) return normalized;
      const parts = normalized.split('.');
      const leaf = parts[parts.length - 1];
      if (leaf && knownSet.has(leaf)) return leaf;
      if (leaf && aliases[leaf]) return aliases[leaf];
    }
    return normalized;
  };

  if (apiError.fieldErrors) {
    for (const [rawKey, messages] of Object.entries(apiError.fieldErrors)) {
      const first = messages[0];
      if (!first) continue;
      const targetKey = resolveFieldKey(rawKey);
      if (knownSet && !knownSet.has(targetKey)) {
        if (!formError) formError = first;
      } else if (!fieldErrors[targetKey]) {
        fieldErrors[targetKey] = first;
      }
    }
  }

  // Se não houve fieldErrors estruturados, tenta inferir campo para erros de negócio conhecidos.
  if (Object.keys(fieldErrors).length === 0) {
    const safeDetail = toastMessage;
    let matchedField = false;
    if (knownSet && apiError.status && apiError.status >= 400 && apiError.status < 500 && apiError.status !== 401 && apiError.status !== 403 && apiError.status !== 429) {
      for (const hint of BUSINESS_ERROR_FIELD_HINTS) {
        if (hint.pattern.test(apiError.detail) || hint.pattern.test(safeDetail)) {
          const target = hint.fields.find((candidate) => knownSet.has(candidate));
          if (target) {
            fieldErrors[target] = hint.message ?? safeDetail;
            matchedField = true;
            break;
          }
        }
      }
    }
    if (!matchedField && safeDetail) {
      formError = safeDetail;
    }
  } else if (apiError.formErrors && apiError.formErrors.length > 0 && !formError) {
    const firstFormErr = apiError.formErrors[0];
    if (firstFormErr && !Object.values(fieldErrors).includes(firstFormErr)) {
      formError = firstFormErr;
    }
  }

  return {
    fieldErrors,
    formError,
    toastMessage,
  };
}
