import type { Pneu } from '@/types/frotawise';
import { getTireRecapStyle } from '@/services/pneusService';

/**
 * Comparação natural para números de fogo (ex.: "2" < "10", "F-02" < "F-10").
 * Espelha `natural_sort_key` do backend para garantir ordem idêntica em API e DEMO.
 */
export function naturalCompareFogo(a: string, b: string): number {
  const partsA = String(a || '').trim().toLowerCase().split(/(\d+)/);
  const partsB = String(b || '').trim().toLowerCase().split(/(\d+)/);
  const len = Math.max(partsA.length, partsB.length);
  for (let i = 0; i < len; i += 1) {
    const pa = partsA[i] ?? '';
    const pb = partsB[i] ?? '';
    if (pa === pb) continue;
    const na = /^\d+$/.test(pa) ? Number(pa) : null;
    const nb = /^\d+$/.test(pb) ? Number(pb) : null;
    if (na !== null && nb !== null) {
      if (na !== nb) return na - nb;
      if (pa.length !== pb.length) return pa.length - pb.length;
    } else if (na !== null) {
      return -1;
    } else if (nb !== null) {
      return 1;
    } else {
      const cmp = pa.localeCompare(pb, 'pt-BR');
      if (cmp !== 0) return cmp;
    }
  }
  return 0;
}

/**
 * Elegibilidade real para montagem no chassi:
 * - Não pode estar montado em nenhum veículo
 * - Não pode estar sucateado
 * - Não pode estar em recapagem externa ('Recapar')
 * - Precisa estar disponível em estoque ('Estocar')
 */
export function isTireEligibleForMounting(
  tire: Pick<Pneu, 'veiculoAtualId' | 'classificacao'>
): boolean {
  if (tire.veiculoAtualId) return false;
  return tire.classificacao === 'Estocar';
}

export function tireLifeOrder(recapagens: number | null | undefined): number {
  const n = Number(recapagens);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0;
}

export function tireLifeGroupLabel(life: number): string {
  if (life <= 0) return 'Novos';
  if (life === 1) return '1ª recapagem';
  if (life === 2) return '2ª recapagem';
  if (life === 3) return '3ª recapagem';
  return `${life}ª recapagem`;
}

/**
 * Ordenação determinística de pneus disponíveis para montagem:
 * 1. Vida crescente (0 = Novos -> 1ª -> 2ª -> 3ª -> 4ª+)
 * 2. Número de fogo em ordem natural
 * 3. ID como desempate estável
 */
export function sortAvailableTiresForMounting<
  T extends Pick<Pneu, 'id' | 'fogo' | 'recapagens'>,
>(tires: readonly T[]): T[] {
  return [...tires].sort((a, b) => {
    const la = tireLifeOrder(a.recapagens);
    const lb = tireLifeOrder(b.recapagens);
    if (la !== lb) return la - lb;
    const cmpFogo = naturalCompareFogo(a.fogo, b.fogo);
    if (cmpFogo !== 0) return cmpFogo;
    return String(a.id).localeCompare(String(b.id));
  });
}

export interface TireLifeGroup<T> {
  life: number;
  label: string;
  color: string;
  tires: T[];
}

/** Agrupa pneus já ordenados por ciclo de vida para exibição visual limpa na bandeja de montagem. */
export function groupAvailableTiresByLife<
  T extends Pick<Pneu, 'id' | 'fogo' | 'recapagens'>,
>(tires: readonly T[]): TireLifeGroup<T>[] {
  const sorted = sortAvailableTiresForMounting(tires);
  const groups = new Map<number, TireLifeGroup<T>>();
  for (const tire of sorted) {
    const life = tireLifeOrder(tire.recapagens);
    let grp = groups.get(life);
    if (!grp) {
      grp = {
        life,
        label: tireLifeGroupLabel(life),
        color: getTireRecapStyle(life).c,
        tires: [],
      };
      groups.set(life, grp);
    }
    grp.tires.push(tire);
  }
  return Array.from(groups.values()).sort((a, b) => a.life - b.life);
}
