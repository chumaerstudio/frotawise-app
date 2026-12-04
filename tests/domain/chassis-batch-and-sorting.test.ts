import { describe, expect, it } from 'vitest';
import {
  groupAvailableTiresByLife,
  isTireEligibleForMounting,
  naturalCompareFogo,
  sortAvailableTiresForMounting,
} from '@/services/pneusAvailability';
import {
  buildChassisBatchPayload,
  computeChassisDraftView,
  extractBatchConflicts,
  stageMountInDraft,
  stageMoveInDraft,
  stageUnmountInDraft,
  undoDraftOp,
  type ChassisDraftOp,
} from '@/components/chassis/useChassisBatchDraft';
import { sortTripsOperational } from '@/services/viagensService';
import { FrotaWiseApiError } from '@/lib/errors';
import type { Pneu } from '@/types/frotawise';

function makeTire(overrides: Partial<Pneu> & { id: string; fogo: string }): Pneu {
  return {
    marca: 'Michelin X Multi Z',
    medida: '295/80 R22.5',
    sulcoMm: 14,
    recapagens: 0,
    kmTotal: 10000,
    classificacao: 'Estocar',
    veiculoAtualId: '',
    posicaoAtual: '',
    localEstoque: 'Prateleira A-01',
    historicoVeiculos: [],
    reformas: [],
    ...overrides,
  };
}

describe('Pneus disponíveis — elegibilidade e ordenação por vida + fogo natural', () => {
  it('exclui pneus montados, sucateados e em recapagem externa', () => {
    const eligible = makeTire({ id: '1', fogo: '10', classificacao: 'Estocar', veiculoAtualId: '' });
    const mounted = makeTire({ id: '2', fogo: '11', classificacao: 'Rodando', veiculoAtualId: 'veh-1', posicaoAtual: '1E' });
    const recaping = makeTire({ id: '3', fogo: '12', classificacao: 'Recapar', veiculoAtualId: '' });
    const scrapped = makeTire({ id: '4', fogo: '13', classificacao: 'Sucatear', veiculoAtualId: '' });

    expect(isTireEligibleForMounting(eligible)).toBe(true);
    expect(isTireEligibleForMounting(mounted)).toBe(false);
    expect(isTireEligibleForMounting(recaping)).toBe(false);
    expect(isTireEligibleForMounting(scrapped)).toBe(false);
  });

  it('ordena deterministicamente: Novos (0) -> 1ª -> 2ª -> 3ª -> 4ª+ com ordenação natural de nº fogo', () => {
    const pool = [
      makeTire({ id: 'a', fogo: 'F-10', recapagens: 2 }),
      makeTire({ id: 'b', fogo: '10', recapagens: 0 }),
      makeTire({ id: 'c', fogo: '2', recapagens: 0 }),
      makeTire({ id: 'd', fogo: 'F-2', recapagens: 2 }),
      makeTire({ id: 'e', fogo: '100', recapagens: 1 }),
      makeTire({ id: 'f', fogo: '12', recapagens: 1 }),
      makeTire({ id: 'g', fogo: '5', recapagens: 4 }),
      makeTire({ id: 'h', fogo: '1', recapagens: 3 }),
    ];

    const sorted = sortAvailableTiresForMounting(pool);
    expect(sorted.map((t) => `${t.recapagens}:${t.fogo}`)).toEqual([
      '0:2',
      '0:10',
      '1:12',
      '1:100',
      '2:F-2',
      '2:F-10',
      '3:1',
      '4:5',
    ]);

    const groups = groupAvailableTiresByLife(pool);
    expect(groups.map((g) => g.label)).toEqual([
      'Novos',
      '1ª recapagem',
      '2ª recapagem',
      '3ª recapagem',
      '4ª recapagem',
    ]);
  });

  it('compara números de fogo naturalmente', () => {
    expect(naturalCompareFogo('2', '10')).toBeLessThan(0);
    expect(naturalCompareFogo('P-02', 'P-10')).toBeLessThan(0);
    expect(naturalCompareFogo('100', '20')).toBeGreaterThan(0);
  });
});

describe('Montagem em lote no chassi — rascunho local, substituição, desfazer e conflitos', () => {
  it('permite montar 10 pneus em lote, remove imediatamente da bandeja e impede duplicidade', () => {
    const available = Array.from({ length: 12 }, (_, idx) =>
      makeTire({ id: `t-${idx + 1}`, fogo: String(100 + idx + 1), recapagens: idx % 3 })
    );
    const slots = ['1E', '1D', '2EE', '2EI', '2DI', '2DE', '3EE', '3EI', '3DI', '3DE'];
    let ops: ChassisDraftOp[] = [];

    for (let i = 0; i < 10; i++) {
      const res = stageMountInDraft(ops, [], available[i], slots[i], 'Caminhão Truck');
      expect(res.error).toBeUndefined();
      ops = res.nextOps;
    }

    // Reposicionar o mesmo pneu mantém uma única operação no rascunho
    const dup = stageMountInDraft(ops, [], available[0], 'ESTEPE-1', 'Caminhão Truck');
    expect(dup.error).toBeUndefined();
    expect(dup.nextOps.filter(op => op.pneuId === available[0].id)).toHaveLength(1);
    expect(dup.nextOps).toHaveLength(10);

    const view = computeChassisDraftView([], available, ops, 'veh-1', 'Caminhão Truck');
    expect(view.effectiveMounted).toHaveLength(10);
    expect(view.effectiveAvailable).toHaveLength(2);
    expect(view.pendingCount).toBe(10);

    const payload = buildChassisBatchPayload('veh-1', 'rev-abc', 150000, ops);
    expect(payload.operacoes).toHaveLength(10);
    expect(payload.expectedRevision).toBe('rev-abc');
    expect(payload.kmVeiculo).toBe(150000);
  });

  it('substitui pneu persistido (Estocar antes de Mount) e desfaz ambos sem colisão', () => {
    const oldTire = makeTire({
      id: 't-old',
      fogo: '001',
      classificacao: 'Rodando',
      veiculoAtualId: 'veh-1',
      posicaoAtual: '1E',
    });
    const newTire = makeTire({ id: 't-new', fogo: '200', classificacao: 'Estocar' });

    const staged = stageMountInDraft([], [oldTire], newTire, '1E', 'Caminhão Truck');
    expect(staged.error).toBeUndefined();
    expect(staged.nextOps.map((o) => `${o.tipo}:${o.pneuId}`)).toEqual([
      'Estocar:t-old',
      'Mount:t-new',
    ]);

    const payload = buildChassisBatchPayload('veh-1', 'rev-1', null, staged.nextOps);
    expect(payload.operacoes[0].tipo).toBe('Estocar');
    expect(payload.operacoes[1].tipo).toBe('Mount');

    // Desfazer o Estocar deve cancelar também o Mount na mesma posição 1E para evitar conflito
    const afterUndo = undoDraftOp(staged.nextOps, staged.nextOps[0].id, 'Caminhão Truck');
    expect(afterUndo).toHaveLength(0);

    // Retirar um pneu em rascunho simplesmente cancela a montagem e devolve aos disponíveis
    const draftOnly = stageMountInDraft([], [], newTire, '1D', 'Caminhão Truck').nextOps;
    const afterRemoveDraft = stageUnmountInDraft(draftOnly, [], newTire, 'Caminhão Truck');
    expect(afterRemoveDraft).toHaveLength(0);
  });

  it('interpreta conflitos estruturados do backend por slot e por pneu', () => {
    const err = new FrotaWiseApiError({
      kind: 'CONFLICT',
      status: 409,
      code: 'CHASSIS_BATCH_CONFLICT',
      title: 'Conflito',
      detail: 'Conflito no lote',
      details: {
        code: 'CHASSIS_BATCH_CONFLICT',
        message: '1 operação em conflito.',
        conflitos: [
          { pneuId: 't-9', fogo: '909', posicao: '2DE', motivo: 'Pneu já montado em outro veículo.' },
        ],
      },
    });
    const parsed = extractBatchConflicts(err);
    expect(parsed.isRevisionConflict).toBe(false);
    expect(parsed.bySlot['2DE']).toContain('outro veículo');
    expect(parsed.byTireId['t-9']).toContain('outro veículo');
  });
});

describe('Viagens — ordenação operacional antes da paginação', () => {
  it('coloca viagens Em andamento primeiro e Concluídas da mais recente para a mais antiga', () => {
    const trips = [
      { id: 'c1', numero: 10, data: '2026-04-01', kmFinal: 10500 },
      { id: 'a2', numero: 15, data: '2026-04-08', kmFinal: null },
      { id: 'c3', numero: 12, data: '2026-04-10', kmFinal: 12000 },
      { id: 'a1', numero: 14, data: '2026-04-05', kmFinal: null },
      { id: 'c2', numero: 11, data: '2026-04-09', kmFinal: 11500 },
    ];
    const sorted = sortTripsOperational(trips);
    expect(sorted.map((t) => t.id)).toEqual(['a1', 'a2', 'c3', 'c2', 'c1']);
  });
});


it('preserves individual kilometers and observations in a batch', () => {
  const tire = { id: 'one', kmTotal: 200, fogo: '1' } as Pneu;
  const payload = buildChassisBatchPayload('v', 'revision', 9000, [{
    id: 'op', tipo: 'Mount', pneuId: tire.id, pneu: tire, posicao: '1E',
    kmFinal: 350, obs: 'Inspeção concluída',
  }]);
  expect(payload.operacoes[0]).toMatchObject({ kmRodados: 150, expectedKmTotal: 200, obs: 'Inspeção concluída' });
  expect(() => buildChassisBatchPayload('v', 'r', 9000, [{
    id: 'op', tipo: 'Mount', pneuId: tire.id, pneu: tire, posicao: '1E', kmFinal: 199,
  }])).toThrow();
});


describe('rodízio em lote', () => {
  const source = makeTire({ id: 's', fogo: '1', veiculoAtualId: 'v', posicaoAtual: 'E1-DIR', classificacao: 'Rodando' });
  const target = makeTire({ id: 't', fogo: '2', veiculoAtualId: 'v', posicaoAtual: 'E1-ESQ', classificacao: 'Rodando' });
  it.each(['E1-ESQ', 'E2-DE', 'E1-DIR'])('preserva uma operação por pneu ao mover para %s', slot => {
    const first = stageMoveInDraft([], [source], source, 'E2-DI').nextOps;
    const repeated = stageMoveInDraft(first, [source], source, slot).nextOps;
    expect(repeated).toHaveLength(1);
    expect(repeated[0]).toMatchObject({ tipo: 'Move', fromPosicao: 'E1-DIR', posicao: slot });
    expect(buildChassisBatchPayload('v', 'rev', 1000, repeated).operacoes[0]).toMatchObject({ tipo: 'Move', fromPosicao: 'E1-DIR', posicao: slot });
  });
  it('troca duas posições e desfaz suas dependências sem colisões', () => {
    const result = stageMoveInDraft([], [source, target], source, target.posicaoAtual).nextOps;
    expect(result).toHaveLength(2);
    const view = computeChassisDraftView([source, target], [], result, 'v');
    expect(view.effectiveMounted.find(t => t.id === source.id)?.posicaoAtual).toBe(target.posicaoAtual);
    expect(view.effectiveMounted.find(t => t.id === target.id)?.posicaoAtual).toBe(source.posicaoAtual);
    expect(undoDraftOp(result, result[0].id)).toHaveLength(0);
    expect(stageUnmountInDraft(result, [source, target], source).filter(op => op.pneuId === source.id)).toHaveLength(1);
  });
});
