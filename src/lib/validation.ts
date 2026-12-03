/**
 * Validações preventivas de domínio e catálogo oficial de categorias de manutenção.
 * Espelha estritamente as regras reais do backend (frotawise-api), preservando
 * campos opcionais, zeros à esquerda e formatos legados suportados.
 */

export const MAINTENANCE_CATEGORY_OUTROS_SERVICOS = 'Outros serviços' as const;

export const MAINTENANCE_CATEGORY_CODES = Object.freeze({
  ELETRICA_ELETRONICA: 'Elétrica/Eletrônica',
  MOTOR: 'Motor',
  SUSPENSAO: 'Suspensão',
  FREIO: 'Freio',
  ACESSORIOS: 'Acessórios',
  LANTERNAGEM: 'Lanternagem',
  OUTROS_SERVICOS: MAINTENANCE_CATEGORY_OUTROS_SERVICOS,
} as const);

export const CATEGORIAS_MANUTENCAO = [
  'Elétrica/Eletrônica',
  'Motor',
  'Suspensão',
  'Freio',
  'Acessórios',
  'Lanternagem',
  MAINTENANCE_CATEGORY_OUTROS_SERVICOS,
] as const;

export type CategoriaManutencao = (typeof CATEGORIAS_MANUTENCAO)[number];

const RENAVAM_WEIGHTS = [3, 2, 9, 8, 7, 6, 5, 4, 3, 2] as const;
const CHASSI_REGEX = /^[A-Z0-9][A-Z0-9-]{4,29}$/;
const ISO_DATE_REGEX = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const MONTH_YM_REGEX = /^\d{4}-(0[1-9]|1[0-2])$/;

function foldCategoryKey(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[\s_-]+/g, ' ')
    .trim()
    .toLowerCase();
}

const CANONICAL_CATEGORIES: Record<string, CategoriaManutencao> = (() => {
  const map: Record<string, CategoriaManutencao> = {};
  for (const cat of CATEGORIAS_MANUTENCAO) {
    map[foldCategoryKey(cat)] = cat;
  }
  map['outros servicos'] = MAINTENANCE_CATEGORY_OUTROS_SERVICOS;
  map['eletrica / eletronica'] = 'Elétrica/Eletrônica';
  map['eletrica/eletronica'] = 'Elétrica/Eletrônica';
  return map;
})();

/** Normaliza aliases (ex.: OUTROS_SERVICOS -> Outros serviços) preservando valores legados. */
export function normalizeMaintenanceCategory(value?: string | null): string {
  const cleaned = String(value ?? '')
    .trim()
    .replace(/\s+/g, ' ');
  if (!cleaned) return '';
  return CANONICAL_CATEGORIES[foldCategoryKey(cleaned)] ?? cleaned;
}

/** Rótulo exibido ao usuário para qualquer categoria de manutenção (inclusive aliases/legados). */
export function formatMaintenanceCategory(value?: string | null): string {
  return normalizeMaintenanceCategory(value);
}

/** Compara duas categorias de manutenção considerando aliases e acentuação. */
export function sameMaintenanceCategory(a?: string | null, b?: string | null): boolean {
  const na = normalizeMaintenanceCategory(a);
  const nb = normalizeMaintenanceCategory(b);
  if (!na && !nb) return true;
  if (!na || !nb) return false;
  return foldCategoryKey(na) === foldCategoryKey(nb);
}

/**
 * Valida RENAVAM (SENATRAN/DENATRAN Módulo 11).
 * - Opcional: vazio/apenas espaços é válido.
 * - Preserva zeros à esquerda e aceita formato legado de 9 dígitos (preenchido com "00").
 */
export function validateRenavam(value?: string | null): string | null {
  if (value === null || value === undefined) return null;
  const raw = String(value).trim();
  if (!raw) return null;
  if (!/^[0-9]+$/.test(raw)) {
    return 'RENAVAM deve conter apenas dígitos numéricos.';
  }
  let normalized = raw;
  if (raw.length === 9) {
    normalized = `00${raw}`;
  } else if (raw.length !== 11) {
    return 'RENAVAM deve conter 11 dígitos (ou 9 dígitos no formato legado).';
  }
  if (normalized === '00000000000') {
    return 'RENAVAM inválido. Confira o número informado no documento do veículo.';
  }
  let sum = 0;
  for (let i = 0; i < 10; i += 1) {
    sum += Number(normalized[i]) * RENAVAM_WEIGHTS[i];
  }
  let dv = 11 - (sum % 11);
  if (dv >= 10) dv = 0;
  if (dv !== Number(normalized[10])) {
    return 'RENAVAM inválido. Confira o número informado no documento do veículo.';
  }
  return null;
}

/**
 * Valida Chassi/VIN (opcional; quando informado: 5 a 30 caracteres ASCII A-Z, 0-9 ou hífen).
 */
export function validateChassi(value?: string | null): string | null {
  if (value === null || value === undefined) return null;
  const cleaned = String(value).trim().toUpperCase();
  if (!cleaned) return null;
  if (!CHASSI_REGEX.test(cleaned)) {
    return 'Chassi/VIN deve conter de 5 a 30 caracteres alfanuméricos (A-Z, 0-9 ou hífen).';
  }
  return null;
}

/** Valida placa de veículo (7 a 10 caracteres, aceita Mercosul e formato padrão com/sem hífen). */
export function validatePlaca(value?: string | null): string | null {
  const cleaned = String(value ?? '').trim();
  if (!cleaned) return 'Informe a placa do veículo.';
  if (cleaned.length < 7 || cleaned.length > 10) {
    return 'Informe uma placa válida (7 a 10 caracteres).';
  }
  return null;
}

/** Valida UF (2 caracteres quando preenchida). */
export function validateUf(value?: string | null, required = false): string | null {
  const cleaned = String(value ?? '').trim();
  if (!cleaned) return required ? 'Informe a UF do veículo.' : null;
  if (cleaned.length !== 2) return 'Informe uma UF válida com 2 letras.';
  return null;
}

/** Valida quantidade de eixos (inteiro entre 2 e 6). */
export function validateEixos(value: string | number | null | undefined): string | null {
  if (value === '' || value === null || value === undefined) {
    return 'Informe uma quantidade válida de eixos.';
  }
  const n = Number(value);
  if (!Number.isInteger(n) || n < 2 || n > 6) {
    return 'Informe uma quantidade válida de eixos (entre 2 e 6).';
  }
  return null;
}

export function validateRequiredText(
  value: string | null | undefined,
  requiredMessage: string,
  options?: { minLength?: number; maxLength?: number; label?: string }
): string | null {
  const cleaned = String(value ?? '').trim();
  if (!cleaned) return requiredMessage;
  if (options?.minLength && cleaned.length < options.minLength) {
    return `${options.label || 'Este campo'} deve conter pelo menos ${options.minLength} caracteres.`;
  }
  if (options?.maxLength && cleaned.length > options.maxLength) {
    return `${options.label || 'Este campo'} deve conter no máximo ${options.maxLength} caracteres.`;
  }
  return null;
}

export function validateOptionalMaxLength(
  value: string | null | undefined,
  maxLength: number,
  label: string
): string | null {
  const cleaned = String(value ?? '').trim();
  if (cleaned.length > maxLength) {
    return `${label} deve conter no máximo ${maxLength} caracteres.`;
  }
  return null;
}

export function validateCnpj(value?: string | null): string | null {
  const cleaned = String(value ?? '').trim();
  if (!cleaned) return 'Informe o CNPJ da empresa.';
  if (cleaned.length < 11 || cleaned.length > 18) {
    return 'Informe um CNPJ válido (entre 11 e 18 caracteres).';
  }
  return null;
}

export function validateEmail(value?: string | null): string | null {
  const cleaned = String(value ?? '').trim();
  if (!cleaned) return 'Informe o e-mail.';
  if (cleaned.length < 5 || cleaned.length > 255 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleaned)) {
    return 'Informe um e-mail válido.';
  }
  return null;
}

export function validatePassword(
  value?: string | null,
  minLength = 12,
  label = 'A senha'
): string | null {
  const raw = String(value ?? '');
  if (!raw) return `Informe ${label.toLowerCase()}.`;
  if (raw.length < minLength) {
    return `${label} deve conter pelo menos ${minLength} caracteres.`;
  }
  if (raw.length > 128) {
    return `${label} deve conter no máximo 128 caracteres.`;
  }
  return null;
}

export function validateInteger(
  value: string | number | null | undefined,
  options: {
    required?: boolean;
    min?: number;
    max?: number;
    gt?: number;
    label?: string;
    requiredMessage?: string;
    invalidMessage?: string;
    minMessage?: string;
    maxMessage?: string;
  } = {}
): string | null {
  const isEmpty = value === '' || value === null || value === undefined;
  if (isEmpty) {
    return options.required ? (options.requiredMessage || `Informe ${options.label || 'um valor inteiro'}.`) : null;
  }
  const n = Number(value);
  if (!Number.isFinite(n) || !Number.isInteger(n)) {
    return options.invalidMessage || `Informe um número inteiro válido${options.label ? ` para ${options.label}` : ''}.`;
  }
  if (options.gt !== undefined && !(n > options.gt)) {
    return options.minMessage || (options.gt === 0 ? 'Informe um valor maior que zero.' : `Deve ser maior que ${options.gt}.`);
  }
  if (options.min !== undefined && n < options.min) {
    return options.minMessage || (options.min === 0 ? `${options.label || 'Este campo'} não pode ser negativo.` : `Deve ser no mínimo ${options.min}.`);
  }
  if (options.max !== undefined && n > options.max) {
    return options.maxMessage || `${options.label || 'Este campo'} deve ser no máximo ${options.max}.`;
  }
  return null;
}

export function validateDecimal(
  value: string | number | null | undefined,
  options: {
    required?: boolean;
    min?: number;
    max?: number;
    gt?: number;
    label?: string;
    requiredMessage?: string;
    invalidMessage?: string;
    minMessage?: string;
    maxMessage?: string;
  } = {}
): string | null {
  const isEmpty = value === '' || value === null || value === undefined;
  if (isEmpty) {
    return options.required ? (options.requiredMessage || `Informe ${options.label || 'um valor'}.`) : null;
  }
  const n = Number(value);
  if (!Number.isFinite(n)) {
    return options.invalidMessage || `Informe um valor numérico válido${options.label ? ` para ${options.label}` : ''}.`;
  }
  if (options.gt !== undefined && !(n > options.gt)) {
    return options.minMessage || (options.gt === 0 ? 'Informe um valor maior que zero.' : `Deve ser maior que ${options.gt}.`);
  }
  if (options.min !== undefined && n < options.min) {
    return options.minMessage || (options.min === 0 ? `${options.label || 'Este campo'} não pode ser negativo.` : `Deve ser no mínimo ${options.min}.`);
  }
  if (options.max !== undefined && n > options.max) {
    return options.maxMessage || `${options.label || 'Este campo'} deve ser no máximo ${options.max}.`;
  }
  return null;
}

export function validateIsoDate(
  value?: string | null,
  options: { required?: boolean; requiredMessage?: string } = {}
): string | null {
  const cleaned = String(value ?? '').trim();
  if (!cleaned) {
    return options.required ? (options.requiredMessage || 'Informe a data.') : null;
  }
  if (!ISO_DATE_REGEX.test(cleaned)) {
    return 'Informe uma data válida.';
  }
  const [y, m, d] = cleaned.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) {
    return 'Informe uma data válida.';
  }
  return null;
}

export function validateMonthYm(
  value?: string | null,
  options: { required?: boolean; requiredMessage?: string } = {}
): string | null {
  const cleaned = String(value ?? '').trim();
  if (!cleaned) {
    return options.required ? (options.requiredMessage || 'Informe o mês (AAAA-MM).') : null;
  }
  if (!MONTH_YM_REGEX.test(cleaned)) {
    return 'Informe o mês no formato AAAA-MM.';
  }
  return null;
}

export function validateMaintenanceCategory(value?: string | null): string | null {
  if (!normalizeMaintenanceCategory(value)) {
    return 'Selecione uma categoria de manutenção.';
  }
  return null;
}

export function validatePaymentPlanFields(form: {
  integrarFinanceiro: boolean;
  pgForma: 'avista' | 'parcelado';
  pgParcelas: string;
  pgVenc: string;
  data?: string;
}): Record<string, string> {
  const errors: Record<string, string> = {};
  if (!form.integrarFinanceiro) return errors;
  if (form.pgForma === 'parcelado') {
    const count = Number(form.pgParcelas);
    if (!Number.isInteger(count) || count < 2 || count > 48) {
      errors.pgParcelas = 'Informe entre 2 e 48 parcelas.';
    }
  }
  const venc = form.pgVenc || form.data || '';
  const vencErr = validateIsoDate(venc, {
    required: true,
    requiredMessage: 'Informe a data de vencimento.',
  });
  if (vencErr) errors.pgVenc = vencErr;
  return errors;
}
