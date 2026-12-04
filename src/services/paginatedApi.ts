import { httpClient } from '@/lib/http/client';
import type {
  Abastecimento,
  AlertaRemold,
  CustoFixo,
  EmpresaConfig,
  Manutencao,
  Multa,
  Pneu,
  TipoFinanceiro,
  Veiculo,
  Viagem,
} from '@/types/frotawise';

export interface PaginationMeta {
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
  hasNext: boolean;
  hasPrev: boolean;
}

export interface PaginatedResponse<T, S = Record<string, unknown>, F = Record<string, unknown>> {
  items: T[];
  pagination: PaginationMeta;
  summary: S;
  facets?: F;
}

export interface BootstrapShellResponse {
  company: EmpresaConfig;
  vehicles: Veiculo[];
  tireAlerts: AlertaRemold[];
  tireAlertsCount: number;
  stockTiresCount: number;
  totalTiresCount: number;
}

export interface AbastecimentoPaginadoItem extends Abastecimento {
  veiculoPlaca: string;
  veiculoUf: string;
  viagemNumero: number | null;
  mediaKmLitro: number | null;
  kmDiff: number | null;
  kmAnterior: number | null;
  kmDivergente: boolean;
}

export interface AbastecimentoPaginadoSummary {
  totalRegistros: number;
  totalFiltrado: number;
  litrosTotal: number;
  gastoTotal: number;
  mediaKmLitro: number | null;
  mediaFrota: number | null;
  veiculosComMedia: number;
  kmEntreMedia: number | null;
  kmTotalEntre: number;
  ultimoComComparacao: { id: string; placa: string; diff: number } | null;
  anomalias: {
    veiculoId: string;
    placa: string;
    uf: string;
    latest: number;
    baseline: number;
    difference: number;
  }[];
}

export interface ViagemPaginadaItem extends Viagem {
  veiculoPlaca: string;
  veiculoUf: string;
}

export interface ViagemPaginadaSummary {
  totalViagens: number;
  emAndamento: number;
  concluidas: number;
  totalKm: number;
  totalReceita: number;
  totalDespesa: number;
  totalAbastecimento: number;
}

export interface PneuPaginadoItem extends Pneu {
  veiculoPlaca: string;
  veiculoUf: string;
  elegivelMontagem: boolean;
}

export interface PneuPaginadoFacets {
  marcas: string[];
  medidas: string[];
  vidas: number[];
  locaisEstoque: string[];
  placas: string[];
}

export interface PneuPaginadoSummary {
  totalTodos: number;
  totalEstoque: number;
  totalDisponiveis: number;
  totalMontados: number;
  totalRecapar: number;
  totalSucatear: number;
  totalFiltrado: number;
}

export interface ChassisStateResponse {
  veiculo: Veiculo;
  chassisRevision: string;
  montados: Pneu[];
  disponiveis: Pneu[];
}

export interface ChassisBatchOperationPayload {
  tipo: 'Mount' | 'Estocar' | 'Move';
  fromPosicao?: string;
  expectedKmTotal?: number;
  pneuId: string;
  posicao?: string | null;
  kmRodados?: number;
  localEstoque?: string;
  obs?: string;
}

export interface ChassisBatchRequestPayload {
  veiculoId: string;
  expectedRevision?: string | null;
  kmVeiculo?: number | null;
  operacoes: ChassisBatchOperationPayload[];
}

export interface ChassisBatchResponse {
  veiculo: Veiculo;
  chassisRevision: string;
  totalOperacoes: number;
  pneusAtualizados: Pneu[];
}

export interface ChassisBatchConflict {
  pneuId?: string;
  fogo?: string;
  posicao?: string;
  motivo: string;
}

export interface VeiculoPaginadoItem extends Veiculo {
  pneusMontados: number;
  despesasTotal: number;
}

export interface VeiculoPaginadoSummary {
  totalVeiculos: number;
  operando: number;
  manutencao: number;
  limiteVeiculosEmpresa: number | null;
  totalFiltrado: number;
}

export interface ManutencaoPaginadaItem extends Manutencao {
  veiculoPlaca: string;
  veiculoUf: string;
}

export interface ManutencaoPaginadaSummary {
  totalRegistros: number;
  totalFiltrado: number;
  valorTotal: number;
  valorTotalGeral: number;
  preventivas: number;
  corretivas: number;
}

export interface MultaPaginadaItem extends Multa {
  veiculoPlaca: string;
  veiculoUf: string;
  nicsVinculadasCount: number;
}

export interface MultaPaginadaSummary {
  totalRegistros: number;
  totalFiltrado: number;
  valorTotal: number;
  valorTotalGeral: number;
  pendentes: number;
  pagas: number;
  emRecurso: number;
}

export interface CustoFixoPaginadoItem extends CustoFixo {
  veiculoPlaca: string;
  veiculoUf: string;
  statusFinanceiroMes: { label: string; tone: 'teal' | 'red' | 'blue'; venc: string } | null;
}

export interface CustoFixoPaginadoSummary {
  totalRegistros: number;
  totalFiltrado: number;
  totalMensalVigente: number;
  porVeiculo: { veiculoId: string; placa: string; uf: string; total: number }[];
}

export interface LancamentoFinanceiroItem {
  key: string;
  origem: 'abastecimento' | 'manutencao' | 'multa' | 'pneu' | 'conta' | 'custoFixo';
  origemId: string;
  idx: number;
  tipo: TipoFinanceiro;
  descricao: string;
  sub: string;
  total: number;
  forma: 'avista' | 'parcelado';
  meioPagamento?: string;
  parcelas: number;
  numParcela: number;
  valor: number;
  primeiroVenc: string;
  vencimento: string;
  pagoEm: string | null;
  hasPlan?: boolean;
  pagas?: Record<string, string>;
}

export interface FinanceiroResumoCategoria {
  tipo: TipoFinanceiro;
  aVencer: number;
  vencido: number;
  pago: number;
  total: number;
  qtd: number;
}

export interface FinanceiroLancamentosSummary {
  periodo: string;
  periodosDisponiveis: string[];
  totalAPagar: number;
  totalAVencer: number;
  totalVencido: number;
  totalPago: number;
  totalLancamentos: number;
  qtdAVencer: number;
  qtdVencidos: number;
  qtdPagos: number;
  qtdVenceHoje: number;
  totalVenceHoje: number;
  qtdProximos7Dias: number;
  totalProximos7Dias: number;
  faturamentoViagens: number;
  qtdViagensPeriodo: number;
  despesasManuaisViagens: number;
  despesasFinanceiras: number;
  resultadoFinanceiro: number;
  valorFiltrado: number;
  resumoPorCategoria: FinanceiroResumoCategoria[];
}

export interface FinanceiroViagemItem {
  id: string;
  numero: number;
  data: string;
  veiculoId: string;
  placa: string;
  uf: string;
  origem: string;
  destino: string;
  faturamento: number;
  despesas: number;
  saldo: number;
  emAndamento: boolean;
}

export interface FinanceiroViagensSummary {
  totalViagens: number;
  faturamentoTotal: number;
  despesasTotal: number;
  saldoTotal: number;
}

export interface UsuarioPaginadoItem {
  id: string;
  nome: string;
  email: string;
  role: 'ADMIN' | 'OPERADOR' | 'DIRETOR';
  ativo: boolean;
  permitirIpExterno: boolean;
  dashboardAccess?: boolean;
  canAccessDashboard?: boolean;
}

export interface UsuarioPaginadoSummary {
  totalUsuarios: number;
  ativos: number;
  totalFiltrado: number;
}

export interface VeiculoHistoricoEvento {
  k: 'm' | 'f' | 'a' | 'v';
  id: string;
  data: string;
  titulo: string;
  texto: string;
  valor: number;
}

export interface VeiculoHistoricoResponse {
  veiculo: Veiculo;
  pneusMontados: Pneu[];
  items: VeiculoHistoricoEvento[];
  pagination: PaginationMeta;
  summary: {
    totalEventos: number;
    totalFiltrado: number;
    totalGastos: number;
  };
}

function cleanParams(params: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '') {
      out[k] = v;
    }
  }
  return out;
}

export async function fetchBootstrapShell(signal?: AbortSignal): Promise<BootstrapShellResponse> {
  const { data } = await httpClient.get<BootstrapShellResponse>('/bootstrap/shell', {
    signal,
    timeout: 25000,
  });
  return data;
}

export async function fetchAbastecimentosPaginado(
  params: { mes?: string; placa?: string; veiculoId?: string; tipo?: string; page: number; pageSize: number },
  signal?: AbortSignal
): Promise<PaginatedResponse<AbastecimentoPaginadoItem, AbastecimentoPaginadoSummary>> {
  const { data } = await httpClient.get<
    PaginatedResponse<AbastecimentoPaginadoItem, AbastecimentoPaginadoSummary>
  >('/abastecimentos/paginado', { params: cleanParams(params), signal, timeout: 25000 });
  return data;
}

export async function fetchViagensPaginado(
  params: { placa?: string; veiculoId?: string; situacao?: string; mes?: string; page: number; pageSize: number },
  signal?: AbortSignal
): Promise<PaginatedResponse<ViagemPaginadaItem, ViagemPaginadaSummary>> {
  const { data } = await httpClient.get<PaginatedResponse<ViagemPaginadaItem, ViagemPaginadaSummary>>(
    '/viagens/paginado',
    { params: cleanParams(params), signal, timeout: 25000 }
  );
  return data;
}

export async function fetchPneusPaginado(
  params: {
    escopo: 'todos' | 'estoque' | 'disponiveis';
    fogo?: string;
    marca?: string;
    medida?: string;
    placa?: string;
    status?: string;
    vida?: string | number;
    localEstoque?: string;
    sortBy?: 'fogo' | 'vida' | 'km' | 'status';
    page: number;
    pageSize: number;
  },
  signal?: AbortSignal
): Promise<PaginatedResponse<PneuPaginadoItem, PneuPaginadoSummary, PneuPaginadoFacets>> {
  const { data } = await httpClient.get<
    PaginatedResponse<PneuPaginadoItem, PneuPaginadoSummary, PneuPaginadoFacets>
  >('/pneus/paginado', { params: cleanParams(params), signal, timeout: 25000 });
  return data;
}

export async function fetchChassiVeiculo(
  veiculoId: string,
  signal?: AbortSignal
): Promise<ChassisStateResponse> {
  const { data } = await httpClient.get<ChassisStateResponse>(
    `/pneus/chassi/${encodeURIComponent(veiculoId)}`,
    { signal, timeout: 25000 }
  );
  return data;
}

export async function submitChassiLote(
  payload: ChassisBatchRequestPayload,
  idempotencyKey: string
): Promise<ChassisBatchResponse> {
  const { data } = await httpClient.post<ChassisBatchResponse>('/pneus/montagem-lote', payload, {
    headers: { 'Idempotency-Key': idempotencyKey },
    timeout: 30000,
  });
  return data;
}

export async function fetchVeiculosPaginado(
  params: { q?: string; status?: string; centroCustoId?: string; page: number; pageSize: number },
  signal?: AbortSignal
): Promise<PaginatedResponse<VeiculoPaginadoItem, VeiculoPaginadoSummary>> {
  const { data } = await httpClient.get<PaginatedResponse<VeiculoPaginadoItem, VeiculoPaginadoSummary>>(
    '/veiculos/paginado',
    { params: cleanParams(params), signal, timeout: 25000 }
  );
  return data;
}

export async function fetchManutencoesPaginado(
  params: { placa?: string; veiculoId?: string; categoria?: string; tipo?: string; q?: string; page: number; pageSize: number },
  signal?: AbortSignal
): Promise<PaginatedResponse<ManutencaoPaginadaItem, ManutencaoPaginadaSummary, { categorias: string[] }>> {
  const { data } = await httpClient.get<
    PaginatedResponse<ManutencaoPaginadaItem, ManutencaoPaginadaSummary, { categorias: string[] }>
  >('/manutencoes/paginado', { params: cleanParams(params), signal, timeout: 25000 });
  return data;
}

export async function fetchMultasPaginado(
  params: { placa?: string; veiculoId?: string; status?: string; tipoLancamento?: string; q?: string; page: number; pageSize: number },
  signal?: AbortSignal
): Promise<PaginatedResponse<MultaPaginadaItem, MultaPaginadaSummary>> {
  const { data } = await httpClient.get<PaginatedResponse<MultaPaginadaItem, MultaPaginadaSummary>>(
    '/multas/paginado',
    { params: cleanParams(params), signal, timeout: 25000 }
  );
  return data;
}

export async function fetchCustosFixosPaginado(
  params: { placa?: string; veiculoId?: string; categoria?: string; ativo?: boolean; page: number; pageSize: number },
  signal?: AbortSignal
): Promise<PaginatedResponse<CustoFixoPaginadoItem, CustoFixoPaginadoSummary>> {
  const { data } = await httpClient.get<
    PaginatedResponse<CustoFixoPaginadoItem, CustoFixoPaginadoSummary>
  >('/custos-fixos/paginado', { params: cleanParams(params), signal, timeout: 25000 });
  return data;
}

export async function fetchUsuariosPaginado(
  params: { q?: string; role?: string; ativo?: boolean; page: number; pageSize: number },
  signal?: AbortSignal
): Promise<PaginatedResponse<UsuarioPaginadoItem, UsuarioPaginadoSummary>> {
  const { data } = await httpClient.get<PaginatedResponse<UsuarioPaginadoItem, UsuarioPaginadoSummary>>(
    '/usuarios/paginado',
    { params: cleanParams(params), signal, timeout: 25000 }
  );
  return data;
}

export interface FinanceiroLancamentosResponse
  extends PaginatedResponse<LancamentoFinanceiroItem, FinanceiroLancamentosSummary> {
  focusItem?: LancamentoFinanceiroItem | null;
}

export async function fetchFinanceiroLancamentos(
  params: {
    periodo: string;
    situacao: 'a_vencer' | 'vencidos' | 'pagos' | 'todos';
    tipo?: string;
    q?: string;
    proximosDias?: number;
    focusKey?: string;
    page: number;
    pageSize: number;
  },
  signal?: AbortSignal
): Promise<FinanceiroLancamentosResponse> {
  const { data } = await httpClient.get<FinanceiroLancamentosResponse>(
    '/financeiro/lancamentos',
    { params: cleanParams(params), signal, timeout: 25000 }
  );
  return data;
}

export async function fetchFinanceiroViagens(
  params: { periodo: string; page: number; pageSize: number },
  signal?: AbortSignal
): Promise<PaginatedResponse<FinanceiroViagemItem, FinanceiroViagensSummary>> {
  const { data } = await httpClient.get<
    PaginatedResponse<FinanceiroViagemItem, FinanceiroViagensSummary>
  >('/financeiro/viagens', { params: cleanParams(params), signal, timeout: 25000 });
  return data;
}

export async function fetchVeiculoHistorico(
  veiculoId: string,
  params: { tipo: 'all' | 'm' | 'f' | 'a' | 'v'; page: number; pageSize: number },
  signal?: AbortSignal
): Promise<VeiculoHistoricoResponse> {
  const { data } = await httpClient.get<VeiculoHistoricoResponse>(
    `/veiculos/${encodeURIComponent(veiculoId)}/historico`,
    { params: cleanParams(params), signal, timeout: 25000 }
  );
  return data;
}
