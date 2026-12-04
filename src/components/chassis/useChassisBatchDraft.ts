import { calcularKmMovimentacao, kmInicialDaProximaMovimentacao } from '@/services/pneuKmService';
import type { TireDraftDetails } from '@/hooks/useFrotaWiseStore';
import type { Pneu } from '@/types/frotawise';
import { normalizeChassisSlotCode } from '@/services/veiculosService';
import { sortAvailableTiresForMounting } from '@/services/pneusAvailability';
import type {
  ChassisBatchConflict,
  ChassisBatchOperationPayload,
  ChassisBatchRequestPayload,
} from '@/services/paginatedApi';
import { FrotaWiseApiError, normalizeApiError } from '@/lib/errors';

export type ChassisDraftOp = Partial<TireDraftDetails> & { swapGroup?: string } & (
  | {
      id: string;
      tipo: 'Mount';
      pneuId: string;
      pneu: Pneu;
      posicao: string;
    }
  | {
      id: string;
      tipo: 'Move';
      pneuId: string;
      pneu: Pneu;
      fromPosicao: string;
      posicao: string;
    }
  | {
      id: string;
      tipo: 'Estocar';
      pneuId: string;
      pneu: Pneu;
      fromPosicao: string;
      localEstoque: string;
    }

)

export interface ChassisDraftView {
  effectiveMounted: Pneu[];
  effectiveAvailable: Pneu[];
  draftSlotCodes: Set<string>;
  draftTireIds: Set<string>;
  pendingCount: number;
}

/**
 * Calcula o estado visual efetivo do chassi + bandeja disponível a partir do
 * estado persistido + lista de operações em rascunho.
 * - Um pneu montado em rascunho desaparece imediatamente dos disponíveis.
 * - Um mesmo pneu nunca pode ocupar duas posições simultâneas.
 */
export function computeChassisDraftView(
  persistedMounted: readonly Pneu[],
  persistedAvailable: readonly Pneu[],
  draftOps: readonly ChassisDraftOp[],
  vehicleId: string,
  categoria?: string
): ChassisDraftView {
  const mountedBySlot = new Map<string, Pneu>();
  const draftSlotCodes = new Set<string>();
  const draftTireIds = new Set<string>();
  const mountedTireIds = new Set<string>();

  for (const t of persistedMounted) {
    const slot = normalizeChassisSlotCode(t.posicaoAtual, categoria);
    if (slot) {
      mountedBySlot.set(slot, { ...t, posicaoAtual: slot });
      mountedTireIds.add(t.id);
    }
  }

  const removedPersisted: Pneu[] = [];
  for (const op of draftOps) {
    draftTireIds.add(op.pneuId);
    if (op.tipo === 'Estocar') {
      const normSlot = normalizeChassisSlotCode(op.fromPosicao, categoria);
      if (mountedBySlot.get(normSlot)?.id === op.pneuId) {
        mountedBySlot.delete(normSlot);
      } else {
        for (const [slotKey, tire] of mountedBySlot.entries()) {
          if (tire.id === op.pneuId) {
            mountedBySlot.delete(slotKey);
            break;
          }
        }
      }
      mountedTireIds.delete(op.pneuId);
      removedPersisted.push({
        ...op.pneu,
        classificacao: 'Estocar',
        veiculoAtualId: '',
        posicaoAtual: '',
        localEstoque: op.localEstoque,
      });
    }
  }

  for (const op of draftOps) {
    if (op.tipo === 'Move') {
      for (const [slot, tire] of mountedBySlot) {
        if (tire.id === op.pneuId) mountedBySlot.delete(slot);
      }
    }
  }

  for (const op of draftOps) {
    if (op.tipo !== 'Estocar') {
      const normSlot = normalizeChassisSlotCode(op.posicao, categoria);
      // Garante que o mesmo pneu não fique em dois slots simultaneamente
      for (const [slotKey, tire] of mountedBySlot.entries()) {
        if (tire.id === op.pneuId) {
          mountedBySlot.delete(slotKey);
        }
      }
      mountedBySlot.set(normSlot, {
        ...op.pneu,
        classificacao: 'Rodando',
        veiculoAtualId: vehicleId,
        posicaoAtual: normSlot,
        localEstoque: '',
      });
      mountedTireIds.add(op.pneuId);
      draftSlotCodes.add(normSlot);
    }
  }

  // Disponíveis = estoque persistido menos os pneus atualmente no chassi efetivo
  // (pneus persistidos removidos neste lote não voltam para montagem no mesmo lote
  // para evitar dupla operação no mesmo pneu).
  const blockedIds = new Set<string>([
    ...mountedTireIds,
    ...removedPersisted.map((t) => t.id),
  ]);
  const effectiveAvailable = sortAvailableTiresForMounting(
    persistedAvailable.filter((t) => !blockedIds.has(t.id))
  );

  return {
    effectiveMounted: Array.from(mountedBySlot.values()),
    effectiveAvailable,
    draftSlotCodes,
    draftTireIds,
    pendingCount: draftOps.length,
  };
}

/**
 * Adiciona uma montagem no rascunho.
 * - Se a posição já tiver um pneu em rascunho, substitui o rascunho anterior devolvendo-o aos disponíveis.
 * - Se a posição já tiver um pneu persistido, encadeia retirada (`Estocar`) + montagem do novo pneu.
 * - Impede que o mesmo pneu seja montado em duas posições diferentes no mesmo lote.
 */
export function stageMountInDraft(
  draftOps: readonly ChassisDraftOp[],
  persistedMounted: readonly Pneu[],
  tire: Pneu,
  slotCode: string,
  categoria?: string,
  defaultStockLoc = 'Almoxarifado'
): { nextOps: ChassisDraftOp[]; error?: string } {
  const normSlot = normalizeChassisSlotCode(slotCode, categoria);
  if (!normSlot) return { nextOps: [...draftOps], error: 'Posição inválida no chassi.' };

  if (persistedMounted.some(item => item.id === tire.id) ||
      draftOps.some(op => op.tipo === 'Mount' && op.pneuId === tire.id)) {
    return stageMoveInDraft(draftOps, persistedMounted, tire, normSlot, categoria);
  }

  if (draftOps.some((op) => op.tipo === 'Estocar' && op.pneuId === tire.id)) {
    return {
      nextOps: [...draftOps],
      error: `O pneu #${tire.fogo} está pendente de retirada neste lote. Desfaça a retirada antes de remontá-lo.`,
    };
  }

  // Remove qualquer Mount em rascunho que já estivesse ocupando esse slot
  let nextOps = draftOps.filter(
    (op) => !(op.tipo === 'Mount' && normalizeChassisSlotCode(op.posicao, categoria) === normSlot)
  );

  // Verifica se há pneu persistido ocupando esse slot que ainda não foi retirado
  const persistedOccupant = computeChassisDraftView(persistedMounted, [], nextOps, '', categoria).effectiveMounted.find(
    (t) => normalizeChassisSlotCode(t.posicaoAtual, categoria) === normSlot
  );
  if (
    persistedOccupant &&
    !nextOps.some((op) => op.tipo === 'Estocar' && op.pneuId === persistedOccupant.id)
  ) {
    if (persistedOccupant.id === tire.id) {
      return { nextOps: [...draftOps] };
    }
    const original = persistedMounted.find(item => item.id === persistedOccupant.id) ?? persistedOccupant;
    nextOps = [
      ...nextOps.filter(op => op.pneuId !== persistedOccupant.id),
      {
        id: `est-${persistedOccupant.id}-${normSlot}`,
        tipo: 'Estocar',
        pneuId: persistedOccupant.id,
        pneu: original,
        fromPosicao: normalizeChassisSlotCode(original.posicaoAtual, categoria),
        localEstoque: persistedOccupant.localEstoque || defaultStockLoc,
      },
    ];
  }

  nextOps = [
    ...nextOps,
    {
      id: `mnt-${tire.id}-${normSlot}`,
      tipo: 'Mount',
      pneuId: tire.id,
      pneu: tire,
      posicao: normSlot,
    },
  ];

  return { nextOps };
}

export function stageMoveInDraft(
  draftOps: readonly ChassisDraftOp[], persistedMounted: readonly Pneu[],
  tire: Pneu, slotCode: string, categoria?: string
): { nextOps: ChassisDraftOp[]; error?: string } {
  const view = computeChassisDraftView(persistedMounted, [], draftOps, tire.veiculoAtualId, categoria);
  const source = view.effectiveMounted.find(item => item.id === tire.id);
  const destination = normalizeChassisSlotCode(slotCode, categoria);
  if (!source || !destination) return { nextOps: [...draftOps], error: 'Pneu ou posição inválida para rodízio.' };
  if (source.posicaoAtual === destination) return { nextOps: [...draftOps] };
  const target = view.effectiveMounted.find(item => item.posicaoAtual === destination);
  const swapGroup = target ? crypto.randomUUID() : undefined;
  const assignments = [{ tire: source, slot: destination }];
  if (target) assignments.push({ tire: target, slot: source.posicaoAtual });
  const nextOps = [...draftOps];
  for (const assignment of assignments) {
    const existing = nextOps.find(op => op.pneuId === assignment.tire.id);
    const persisted = persistedMounted.find(item => item.id === assignment.tire.id);
    if (!persisted && existing?.tipo !== 'Mount') return { nextOps: [...draftOps], error: 'O pneu pertence a outro veículo.' };
    const op: ChassisDraftOp = existing?.tipo === 'Mount'
      ? { ...existing, posicao: assignment.slot }
      : { ...existing, id: existing?.id ?? `move-${assignment.tire.id}-${crypto.randomUUID()}`, tipo: 'Move',
          pneuId: assignment.tire.id, pneu: existing?.pneu ?? persisted!,
          fromPosicao: persisted!.posicaoAtual, posicao: assignment.slot };
    const index = nextOps.findIndex(item => item.pneuId === op.pneuId);
    if (index < 0) nextOps.push({ ...op, swapGroup });
    else nextOps[index] = { ...op, swapGroup };
  }
  return { nextOps };
}

/**
 * Retira um pneu do chassi no rascunho:
 * - Se era apenas uma montagem em rascunho, cancela essa montagem devolvendo o pneu aos disponíveis.
 * - Se era um pneu persistido no chassi, adiciona uma operação `Estocar`.
 */
export function stageUnmountInDraft(
  draftOps: readonly ChassisDraftOp[],
  persistedMounted: readonly Pneu[],
  tire: Pneu,
  categoria?: string,
  defaultStockLoc = 'Almoxarifado'
): ChassisDraftOp[] {
  const isDraftMount = draftOps.some((op) => op.tipo === 'Mount' && op.pneuId === tire.id);
  if (isDraftMount) {
    return draftOps.filter((op) => !(op.tipo === 'Mount' && op.pneuId === tire.id));
  }
  const persisted = persistedMounted.find((t) => t.id === tire.id);
  if (!persisted) return [...draftOps];
  if (draftOps.some((op) => op.tipo === 'Estocar' && op.pneuId === tire.id)) {
    return [...draftOps];
  }
  const fromSlot = normalizeChassisSlotCode(persisted.posicaoAtual, categoria);
  return [
    ...draftOps.filter(op => op.pneuId !== tire.id),
    {
      id: `est-${persisted.id}-${fromSlot}`,
      tipo: 'Estocar',
      pneuId: persisted.id,
      pneu: persisted,
      fromPosicao: fromSlot,
      localEstoque: persisted.localEstoque || defaultStockLoc,
    },
  ];
}

/**
 * Desfaz uma operação individual do rascunho.
 * Se desfizer uma retirada (`Estocar`) em um slot que já recebeu uma nova montagem (`Mount`) no mesmo lote,
 * também remove a nova montagem desse slot para evitar colisão de posição.
 */
export function undoDraftOp(
  draftOps: readonly ChassisDraftOp[],
  opId: string,
  categoria?: string
): ChassisDraftOp[] {
  const group = draftOps.find(op => op.id === opId)?.swapGroup;
  const removed = new Set(draftOps.filter(op => op.id === opId || (group && op.swapGroup === group)).map(op => op.id));
  let changed = true;
  while (changed) {
    changed = false;
    const restored = draftOps.flatMap(op => removed.has(op.id) && op.tipo !== 'Mount'
      ? [normalizeChassisSlotCode(op.fromPosicao, categoria)] : []);
    for (const op of draftOps) {
      if (!removed.has(op.id) && op.tipo !== 'Estocar' && restored.includes(normalizeChassisSlotCode(op.posicao, categoria))) {
        removed.add(op.id);
        changed = true;
      }
    }
  }
  return draftOps.filter(op => !removed.has(op.id));
}

function operationKm(op: ChassisDraftOp): number {
  const result = calcularKmMovimentacao(kmInicialDaProximaMovimentacao(op.pneu), op.kmFinal);
  if (!result.ok) throw new Error(result.erro);
  if (!Number.isSafeInteger(result.km) || result.km > 10_000_000) throw new Error('KM da movimentação fora do limite permitido.');
  return result.km;
}

/** Monta payload determinístico do lote: retiradas primeiro, montagens depois. */
export function buildChassisBatchPayload(
  veiculoId: string,
  expectedRevision: string | null | undefined,
  kmVeiculo: number | null | undefined,
  draftOps: readonly ChassisDraftOp[]
): ChassisBatchRequestPayload {
  const unmounts: ChassisBatchOperationPayload[] = draftOps
    .filter((op): op is Extract<ChassisDraftOp, { tipo: 'Estocar' }> => op.tipo === 'Estocar')
    .map((op) => ({
      tipo: 'Estocar',
      pneuId: op.pneuId,
      localEstoque: op.localEstoque || 'Almoxarifado',
      obs: op.obs ?? '',
      kmRodados: operationKm(op),
      expectedKmTotal: op.pneu.kmTotal,
    }));

  const moves: ChassisBatchOperationPayload[] = draftOps
    .filter((op): op is Extract<ChassisDraftOp, { tipo: 'Move' }> => op.tipo === 'Move')
    .map(op => ({ tipo: 'Move', pneuId: op.pneuId, fromPosicao: op.fromPosicao, posicao: op.posicao,
      kmRodados: operationKm(op), expectedKmTotal: op.pneu.kmTotal, obs: op.obs ?? '' }));

  const mounts: ChassisBatchOperationPayload[] = draftOps
    .filter((op): op is Extract<ChassisDraftOp, { tipo: 'Mount' }> => op.tipo === 'Mount')
    .map((op) => ({
      tipo: 'Mount',
      pneuId: op.pneuId,
      posicao: op.posicao,
      obs: op.obs ?? '',
      kmRodados: operationKm(op),
      expectedKmTotal: op.pneu.kmTotal,
    }));

  return {
    veiculoId,
    expectedRevision: expectedRevision || null,
    kmVeiculo: kmVeiculo != null && Number.isFinite(kmVeiculo) ? kmVeiculo : null,
    operacoes: [...unmounts, ...moves, ...mounts],
  };
}

export interface ParsedBatchConflict {
  summary: string;
  isRevisionConflict: boolean;
  bySlot: Record<string, string>;
  byTireId: Record<string, string>;
  list: ChassisBatchConflict[];
}

export function extractBatchConflicts(err: unknown): ParsedBatchConflict {
  const apiErr = err instanceof FrotaWiseApiError ? err : normalizeApiError(err);
  const rawDetails = apiErr.details;
  const code = String(rawDetails?.code || apiErr.code || '');
  const isRevisionConflict = code === 'CHASSIS_REVISION_CONFLICT';
  const conflictsList = rawDetails?.conflicts ?? rawDetails?.conflitos;
  const conflictsRaw = Array.isArray(conflictsList)
    ? (conflictsList as ChassisBatchConflict[])
    : [];

  const bySlot: Record<string, string> = {};
  const byTireId: Record<string, string> = {};
  for (const c of conflictsRaw) {
    if (c.posicao) bySlot[c.posicao] = c.motivo;
    if (c.pneuId) byTireId[c.pneuId] = c.motivo;
  }

  return {
    summary: String(rawDetails?.message || apiErr.detail || 'Não foi possível salvar a configuração do chassi.'),
    isRevisionConflict,
    bySlot,
    byTireId,
    list: conflictsRaw,
  };
}
