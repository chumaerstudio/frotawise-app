import type { HistoricoPneu, Pneu, TipoOperacaoPneu } from '@/types/frotawise';

/**
 * Regras de quilometragem individual do pneu.
 *
 *   KM DA MOVIMENTAÇÃO = KM FINAL − KM INICIAL
 *
 * O KM inicial de uma nova movimentação é sempre o último KM rodado do próprio
 * pneu (`kmTotal`), nunca digitado e nunca o hodômetro do veículo. O KM do
 * pneu é consolidado nas movimentações. A saída desconta as distâncias já
 * registradas desde a instalação. O backend confirma o cálculo autoritativo.
 *
 * Todas as funções são puras: recebem o pneu e devolvem um novo pneu.
 */

export const TIPOS_MOVIMENTACAO: ReadonlySet<string> = new Set<TipoOperacaoPneu>([
  'Mount',
  'Move',
  'Estocar',
  'Recapar',
  'Sucatear',
  'AddKm',
]);

export interface MovimentacaoPneuInput {
  /** Chave de idempotência: o mesmo movId nunca é aplicado duas vezes. */
  movId: string;
  tipo: TipoOperacaoPneu;
  data: string;
  /** KM final informado. Vazio preserva a consolidação automática na saída. */
  kmFinal: number | null;
  placa: string;
  modelo: string;
  veiculoId?: string;
  /** Leitura absoluta do hodômetro do veículo, quando informada. */
  kmVeiculo?: number | null;
  obs: string;
}

export interface ResultadoMovimentacao {
  tire: Pneu;
  erro?: string;
  duplicada?: boolean;
  kmMovimentacao?: number;
}

const num = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

/** Último KM rodado do pneu: é o KM inicial da próxima movimentação. */
export const kmInicialDaProximaMovimentacao = (t: Pick<Pneu, 'kmTotal'>): number =>
  Math.max(0, num(t.kmTotal));

export function calcularKmMovimentacao(
  kmInicial: number,
  kmFinal: number | null | undefined
): { ok: true; km: number; kmFinal: number } | { ok: false; erro: string } {
  if (kmFinal === null || kmFinal === undefined || Number.isNaN(kmFinal)) {
    return { ok: true, km: 0, kmFinal: kmInicial };
  }
  if (!Number.isFinite(kmFinal) || kmFinal < 0) {
    return { ok: false, erro: 'Informe um KM final válido.' };
  }
  if (kmFinal < kmInicial) {
    return {
      ok: false,
      erro: `O KM final (${fmt(kmFinal)}) não pode ser menor que o KM inicial (${fmt(kmInicial)}).`,
    };
  }
  return { ok: true, km: kmFinal - kmInicial, kmFinal };
}

const fmt = (n: number) => new Intl.NumberFormat('pt-BR').format(n);

export function rodagemDaInstalacao(tire: Pneu, kmVeiculo: number) {
  const history = tire.historicoVeiculos ?? [];
  let start = -1;
  for (let index = history.length - 1; index >= 0; index--) {
    const row = history[index];
    if (row.tipo === 'Mount' && row.veiculoId === tire.veiculoAtualId &&
      (tire.hodometroInstalacaoKm == null || (row.hodometroInstalacaoKm ?? row.kmVeiculo) === tire.hodometroInstalacaoKm)) {
      start = index;
      break;
    }
  }
  const mount = history[start];
  const reference = tire.veiculoAtualId && mount ? mount.hodometroInstalacaoKm ?? mount.kmVeiculo ?? null : null;
  const travelled = reference === null ? 0 : Math.max(0, kmVeiculo - reference);
  const accounted = history.slice(start + 1).filter(row => !row.cancelada).reduce((sum, row) => sum + (row.kmRodados ?? 0), 0);
  return { reference, travelled, accounted, pending: reference === null ? 0 : Math.max(0, travelled - accounted) };
}

export function calcularMovimentacaoComRodagem(tire: Pneu, kmFinal: number | null, kmVeiculo: number, settle: boolean) {
  const initial = kmInicialDaProximaMovimentacao(tire);
  const manual = calcularKmMovimentacao(initial, kmFinal);
  if (!manual.ok) return manual;
  const mileage = rodagemDaInstalacao(tire, kmVeiculo);
  const km = settle ? Math.max(manual.km, mileage.pending) : manual.km;
  return { ok: true as const, km, kmFinal: initial + km };
}

export function registrarMovimentacao(
  tire: Pneu,
  input: MovimentacaoPneuInput
): ResultadoMovimentacao {
  const historico = tire.historicoVeiculos || [];
  if (historico.some((h) => h.id === input.movId)) {
    return { tire, duplicada: true };
  }
  const kmInicial = kmInicialDaProximaMovimentacao(tire);
  const calc = calcularMovimentacaoComRodagem(tire, input.kmFinal, input.kmVeiculo ?? 0,
    ['Move', 'Estocar', 'Recapar', 'Sucatear'].includes(input.tipo));
  if (!calc.ok) return { tire, erro: calc.erro };

  const entrada: HistoricoPneu = {
    id: input.movId,
    tipo: input.tipo,
    placa: input.placa,
    modelo: input.modelo,
    veiculoId: input.veiculoId,
    hodometroInstalacaoKm: input.tipo === 'Mount' ? input.kmVeiculo : tire.hodometroInstalacaoKm,
    kmInicial,
    kmFinal: calc.kmFinal,
    kmRodados: calc.km,
    kmVeiculo:
      input.kmVeiculo !== null && input.kmVeiculo !== undefined && Number.isFinite(input.kmVeiculo)
        ? input.kmVeiculo
        : null,
    data: input.data,
    obs: input.obs,
  };
  return {
    tire: {
      ...tire,
      kmTotal: kmInicial + calc.km,
      hodometroInstalacaoKm: input.tipo === 'Mount' ? input.kmVeiculo : tire.hodometroInstalacaoKm,
      historicoVeiculos: [...historico, entrada],
    },
    kmMovimentacao: calc.km,
  };
}

/** Soma das distâncias válidas (não canceladas) do histórico individual do pneu. */
export const somaKmValidos = (t: Pick<Pneu, 'historicoVeiculos'>): number =>
  (t.historicoVeiculos || [])
    .filter((h) => !h.cancelada)
    .reduce((acc, h) => acc + num(h.kmRodados), 0);

export const kmConsistente = (t: Pick<Pneu, 'kmTotal' | 'historicoVeiculos'>): boolean =>
  Math.abs(somaKmValidos(t) - num(t.kmTotal)) < 1e-6;

export const ehMovimentacao = (h: HistoricoPneu): boolean =>
  !!h.tipo && TIPOS_MOVIMENTACAO.has(h.tipo) && h.kmInicial !== undefined;

/**
 * Só a última entrada válida do histórico pode ser editada/cancelada, porque o
 * KM inicial de cada movimentação é encadeado com o KM final da anterior.
 */
export function ultimaMovimentacaoEditavel(t: Pick<Pneu, 'historicoVeiculos'>): HistoricoPneu | null {
  const validas = (t.historicoVeiculos || []).filter((h) => !h.cancelada);
  const ultima = validas[validas.length - 1];
  return ultima && ehMovimentacao(ultima) ? ultima : null;
}

export function editarKmFinalMovimentacao(
  tire: Pneu,
  movId: string,
  novoKmFinal: number
): ResultadoMovimentacao {
  const alvo = ultimaMovimentacaoEditavel(tire);
  if (!alvo || alvo.id !== movId) {
    return {
      tire,
      erro: 'Somente a última movimentação do pneu pode ser editada, para manter o KM encadeado.',
    };
  }
  const calc = calcularKmMovimentacao(num(alvo.kmInicial), novoKmFinal);
  if (!calc.ok) return { tire, erro: calc.erro };
  const delta = calc.km - num(alvo.kmRodados);
  if (delta === 0 && calc.kmFinal === num(alvo.kmFinal)) return { tire, duplicada: true };
  return {
    tire: {
      ...tire,
      kmTotal: Math.max(0, num(tire.kmTotal) + delta),
      historicoVeiculos: (tire.historicoVeiculos || []).map((h) =>
        h.id === movId ? { ...h, kmFinal: calc.kmFinal, kmRodados: calc.km } : h
      ),
    },
    kmMovimentacao: calc.km,
  };
}

/**
 * Cancela a última movimentação: estorna o KM e mantém o registro no histórico
 * como cancelado (não é apagado). A posição/local do pneu não é revertida.
 */
export function cancelarMovimentacao(tire: Pneu, movId: string, data: string): ResultadoMovimentacao {
  const alvo = ultimaMovimentacaoEditavel(tire);
  if (!alvo || alvo.id !== movId) {
    return {
      tire,
      erro: 'Somente a última movimentação do pneu pode ser cancelada, para manter o KM encadeado.',
    };
  }
  return {
    tire: {
      ...tire,
      kmTotal: Math.max(0, num(tire.kmTotal) - num(alvo.kmRodados)),
      historicoVeiculos: (tire.historicoVeiculos || []).map((h) =>
        h.id === movId ? { ...h, cancelada: true, canceladaEm: data } : h
      ),
    },
    kmMovimentacao: 0,
  };
}

/** Ajuste manual do KM acumulado (edição do cadastro) registrado no histórico. */
export function aplicarAjusteKm(tire: Pneu, novoKm: number, id: string, data: string): Pneu {
  const alvo = Math.max(0, num(novoKm));
  const atual = num(tire.kmTotal);
  if (alvo === atual) return tire;
  return {
    ...tire,
    kmTotal: alvo,
    historicoVeiculos: [
      ...(tire.historicoVeiculos || []),
      {
        id,
        tipo: 'Ajuste',
        placa: 'AJUSTE-MANUAL',
        modelo: 'Edição do cadastro',
        kmInicial: atual,
        kmFinal: alvo,
        kmRodados: alvo - atual,
        data,
        obs: 'Ajuste do KM acumulado no cadastro do pneu',
      },
    ],
  };
}
