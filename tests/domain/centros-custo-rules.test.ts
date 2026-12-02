import { describe, expect, it } from 'vitest';
import { getTireLimits, INITIAL_COMPANY } from '@/services/pneusService';
import type { EmpresaConfig } from '@/types/frotawise';

describe('precedência de 4 camadas de regras de pneus por Centro de Custo', () => {
  const company: EmpresaConfig = {
    ...INITIAL_COMPANY,
    regrasPneus: {
      ...INITIAL_COMPANY.regrasPneus,
      kmEstocar: 40000,
      kmRecapar: 100000,
      kmSucatear: 270000,
      alertaProximidadeKm: 4000,
    },
    regrasModelos: [
      { id: 'gm-1', marca: 'Michelin', medida: '295/80R22.5', km1: 80000, km2: 70000, km3: 60000, kmSucata: 210000 },
    ],
    centrosCusto: [
      {
        id: 'cc-1',
        nome: 'Severo',
        ativo: true,
        kmAlertaPreventiva: 1500,
        regrasPneus: {
          ...INITIAL_COMPANY.regrasPneus,
          kmEstocar: 30000,
          kmRecapar: 60000,
          kmSucatear: 150000,
          alertaProximidadeKm: 3500,
        },
        regrasModelos: [
          { id: 'cc-r1', marca: 'Pirelli', medida: '295/80R22.5', km1: 45000, km2: 40000, km3: 35000, kmSucata: 120000 },
        ],
        regrasManutencao: [],
      },
    ],
  };

  it('aplica precedência: CC específico -> Global específico -> CC geral -> Global geral', () => {
    const t1 = getTireLimits({ marca: 'Pirelli', medida: '295/80R22.5', recapagens: 0 }, company, 'cc-1');
    expect(t1.kmRecapar).toBe(45000);
    expect(t1.kmAlerta).toBe(3500);

    const t2 = getTireLimits({ marca: 'Michelin', medida: '295/80R22.5', recapagens: 0 }, company, 'cc-1');
    expect(t2.kmRecapar).toBe(80000);
    expect(t2.rule?.id).toBe('gm-1');

    const t3 = getTireLimits({ marca: 'Goodyear', medida: '295/80R22.5', recapagens: 0 }, company, 'cc-1');
    expect(t3.kmRecapar).toBe(60000);
    expect(t3.rule).toBeNull();

    const t4 = getTireLimits({ marca: 'Goodyear', medida: '295/80R22.5', recapagens: 0 }, company, null);
    expect(t4.kmRecapar).toBe(100000);
    expect(t4.kmAlerta).toBe(4000);
  });
});
