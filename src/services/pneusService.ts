import type { EmpresaConfig, Pneu, RegraModeloPneu } from '@/types/frotawise';
import type { PneuApiDTO } from '@/types/domain';
import { httpClient } from '@/lib/http/client';
import { normalizeApiError } from '@/lib/errors';
import { mapPneuDtoToViewModel, mapVeiculoDtoToViewModel } from '@/lib/mappers';

export const INITIAL_COMPANY: EmpresaConfig = {
  nomeEmpresa: 'EcoFrota Logística & Transportes Ltda',
  cnpj: '12.345.678/0001-90',
  logoUrl: '',
  regrasModelos: [],
  regrasManutencao: [],
  centrosCusto: [],
  regrasPneus: {
    kmEstocar: 40000,
    kmRecapar: 75000,
    kmSucatear: 130000,
    msgEstocar: 'Retirar do veículo e enviar ao almoxarifado para reserva/rodízio.',
    msgRecapar: 'Enviar carcaça para recapadora credenciada e atualizar ciclo.',
    msgSucatear: 'Descarte técnico obrigatório. Carcaça no limite de segurança.',
    alertaProximidadeKm: 5000,
  },
};

const T = (
  id: string,
  fogo: string,
  marca: string,
  sulcoMm: number,
  recapagens: number,
  kmTotal: number,
  classificacao: Pneu['classificacao'],
  veiculoAtualId: string,
  posicaoAtual: string,
  localEstoque: string,
  historicoVeiculos: Pneu['historicoVeiculos']
): Pneu => ({
  id,
  fogo,
  marca,
  medida: '295/80 R22.5',
  sulcoMm,
  recapagens,
  kmTotal,
  classificacao,
  veiculoAtualId,
  posicaoAtual,
  localEstoque,
  historicoVeiculos,
  tipoBanda: '',
  reformas: [],
});

const H = (id: string, placa: string, modelo: string, kmRodados: number, data: string, obs: string) => ({
  id,
  placa,
  modelo,
  kmRodados,
  data,
  obs,
});

export const INITIAL_TIRES: Pneu[] = [
  T('t1', '233', 'Michelin X Multi Z', 8.5, 1, 78500, 'Rodando', 'v1', 'E2-EE', '', [
    H('h1', 'BRA-8E19', 'Volvo FH 540', 48500, '2025-11-10', '1ª vida completa'),
    H('h2', 'OPG-2469', 'Scania R450 Plus', 30000, '2026-04-15', 'Após 1ª recapagem'),
  ]),
  T('t2', '232', 'Michelin X Multi Z', 8.2, 1, 76200, 'Recapar', 'v1', 'E2-EI', '', [
    H('h3', 'OPG-2469', 'Scania R450 Plus', 76200, '2026-05-01', 'Rodagem contínua'),
  ]),
  T('t3', '230', 'Bridgestone R268', 9.0, 1, 64000, 'Rodando', 'v1', 'E2-DI', '', [
    H('h4', 'OPG-2469', 'Scania R450 Plus', 64000, '2026-02-12', 'Eixo tração'),
  ]),
  T('t4', '231', 'Bridgestone R268', 8.8, 1, 64000, 'Rodando', 'v1', 'E2-DE', '', [
    H('h5', 'OPG-2469', 'Scania R450 Plus', 64000, '2026-02-12', 'Eixo tração'),
  ]),
  T('t5', '217', 'Goodyear KMax S', 7.4, 1, 81200, 'Rodando', 'v1', 'E3-EE', '', [
    H('h6', 'GTR-9A11', 'MB Atego 2430', 41200, '2025-09-20', 'Rodou no toco'),
    H('h7', 'OPG-2469', 'Scania R450 Plus', 40000, '2026-03-18', 'Transferido para truck'),
  ]),
  T('t6', '216', 'Goodyear KMax S', 7.5, 1, 80900, 'Rodando', 'v1', 'E3-EI', '', [
    H('h8', 'OPG-2469', 'Scania R450 Plus', 80900, '2026-03-18', '3º Eixo'),
  ]),
  T('t7', '214', 'Goodyear KMax S', 7.1, 1, 82400, 'Rodando', 'v1', 'E3-DI', '', [
    H('h9', 'OPG-2469', 'Scania R450 Plus', 82400, '2026-03-18', '3º Eixo'),
  ]),
  T('t8', '215', 'Goodyear KMax S', 3.1, 3, 136500, 'Sucatear', 'v1', 'E3-DE', '', [
    H('h10', 'BRA-8E19', 'Volvo FH 540', 86500, '2025-10-10', 'Duas vidas no Volvo'),
    H('h11', 'OPG-2469', 'Scania R450 Plus', 50000, '2026-04-02', 'Final de vida'),
  ]),
  T('t9', '369', 'Pirelli FR01', 14.5, 0, 12400, 'Rodando', 'v1', 'E1-DIR', '', [
    H('h12', 'OPG-2469', 'Scania R450 Plus', 12400, '2026-06-01', 'Direcional Novo'),
  ]),
  T('t10', '370', 'Pirelli FR01', 15.0, 0, 0, 'Estocar', '', '', 'Prateleira A-01', []),
  T('t11', '405', 'Continental HSR2', 11.2, 2, 94000, 'Estocar', '', '', 'Prateleira B-04', [
    H('h13', 'BRA-8E19', 'Volvo FH 540', 54000, '2025-08-19', '1ª vida'),
    H('h14', 'GTR-9A11', 'MB Atego 2430', 40000, '2026-01-25', 'Retornado de recapagem'),
  ]),
];

const RECAP_COLORS = ['#1C2524', '#715116', '#B77A04', '#E0560C', '#C8372D'];

export function getTireRecapStyle(recapagens: number) {
  const cycle = Math.max(0, Math.trunc(Number(recapagens) || 0));
  const c = RECAP_COLORS[cycle] ?? `hsl(${(cycle * 137) % 360} 60% 34%)`;
  return { c, label: cycle === 0 ? 'Novo' : `${cycle}ª recapagem` };
}

export function getTireRecapLegend(tires: Pneu[]) {
  const cycles = new Set([0, 1, 2, 3, 4, ...tires.map(t => t.recapagens)]);
  return [...cycles].sort((a, b) => a - b).map(getTireRecapStyle);
}

export const normTxt = (v?: string) => String(v || '').toLowerCase().replace(/\s+/g, ' ').trim();
export const normMedida = (v?: string) => String(v || '').toLowerCase().replace(/\s+/g, '');

export const findTireRule = (
  tire: Pick<Pneu, 'marca' | 'medida'>,
  regras?: RegraModeloPneu[]
): RegraModeloPneu | null =>
  (regras || [])
    .filter(
      (r) =>
        r.marca &&
        normTxt(tire.marca).includes(normTxt(r.marca)) &&
        (!r.medida || normMedida(r.medida) === normMedida(tire.medida))
    )
    .sort(
      (a, b) =>
        (b.medida ? 1000 : 0) + b.marca.length - ((a.medida ? 1000 : 0) + a.marca.length)
    )[0] || null;

export const getTireLimits = (
  tire: Pick<Pneu, 'marca' | 'medida' | 'recapagens'>,
  company: EmpresaConfig,
  centroCustoId?: string | null
) => {
  // Precedência oficial alinhada ao backend:
  // 1) Regra específica do Centro de Custo ativo
  // 2) Regra específica global da empresa
  // 3) Limites gerais do Centro de Custo ativo
  // 4) Limites gerais da empresa
  const centro = (company.centrosCusto || []).find((item) => item.id === centroCustoId && item.ativo);
  const g = centro?.regrasPneus || company.regrasPneus;
  const ccRule = centro?.regrasModelos?.length ? findTireRule(tire, centro.regrasModelos) : null;
  const rule = ccRule || findTireRule(tire, company.regrasModelos);
  const kmAlerta = Math.max(0, Number(g.alertaProximidadeKm) || 0);
  if (!rule) return {
    kmRecapar: g.kmRecapar,
    kmSucatear: g.kmSucatear,
    kmEstocar: g.kmEstocar,
    kmAlerta,
    etapa: null,
    rule: null,
    regras: g,
  };
  const rc = Number(tire.recapagens) || 0;
  const alvo = Number([rule.km1, rule.km2, rule.km3][rc]);
  return {
    kmRecapar: rc >= 3 ? Infinity : alvo > 0 ? alvo : g.kmRecapar,
    kmSucatear: Number(rule.kmSucata) > 0 ? Number(rule.kmSucata) : g.kmSucatear,
    kmEstocar: g.kmEstocar,
    kmAlerta,
    etapa: rc < 3 ? rc + 1 : null,
    rule,
    regras: g,
  };
};

export interface AlocarPneuCommand {
  pneuId: string;
  veiculoId: string;
  posicao: string;
  kmInstalacao: number;
  dataOperacao: string;
  idempotencyKey: string;
}

export interface RetirarPneuCommand {
  pneuId: string;
  kmRetirada: number;
  destino: 'Estocar' | 'Recapar' | 'Sucatear';
  localEstoque: string;
  motivo: string;
  sulcoMm?: number;
  dataOperacao: string;
  idempotencyKey: string;
}

export interface OperacaoPneuResult {
  pneu: Pneu;
  veiculoAfetado?: ReturnType<typeof mapVeiculoDtoToViewModel>;
}

export function createIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID();
  }
  return 'fw-idem-' + Date.now() + '-' + Math.random().toString(36).slice(2, 11);
}

export const pneusService = {
  async list(): Promise<Pneu[]> {
    try {
      const response = await httpClient.get<PneuApiDTO[]>('/pneus');
      return response.data.map(mapPneuDtoToViewModel);
    } catch (error) {
      throw normalizeApiError(error);
    }
  },

  async alocar(cmd: AlocarPneuCommand): Promise<OperacaoPneuResult> {
    if (!cmd.veiculoId || !cmd.posicao) throw new Error('Veículo e posição obrigatórios.');
    try {
      const response = await httpClient.post<PneuApiDTO>(`/pneus/${encodeURIComponent(cmd.pneuId)}/operacao`, {
        targetAction: 'Mount', targetVehicleId: cmd.veiculoId,
        targetSlotCode: cmd.posicao, hodometroInstalacaoKm: cmd.kmInstalacao,
      }, {headers: {'Idempotency-Key': cmd.idempotencyKey}});
      return {pneu: mapPneuDtoToViewModel(response.data)};
    } catch(error){throw normalizeApiError(error);}
  },
  async retirar(cmd: RetirarPneuCommand): Promise<OperacaoPneuResult> {
    try {
      const response = await httpClient.post<PneuApiDTO>(`/pneus/${encodeURIComponent(cmd.pneuId)}/operacao`, {
        targetAction: cmd.destino, hodometroRetiradaKm: cmd.kmRetirada,
        localEstoque: cmd.localEstoque, obs: cmd.motivo,
      }, {headers: {'Idempotency-Key':cmd.idempotencyKey}});
      return {pneu: mapPneuDtoToViewModel(response.data)};
    } catch(error){throw normalizeApiError(error);}
  },
};
