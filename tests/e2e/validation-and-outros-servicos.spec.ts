import { expect, test, type Page } from '@playwright/test';
import { DASHBOARD_PRESETS } from '../../src/components/dashboard/presets';
import { DEMO_ADMIN_CAPABILITIES } from '../../src/lib/permissions';

interface MockState {
  company: {
    nomeEmpresa: string;
    cnpj: string;
    logoUrl: string;
    regrasPneus: {
      kmEstocar: number;
      kmRecapar: number;
      kmSucatear: number;
      alertaProximidadeKm: number;
      msgEstocar: string;
      msgRecapar: string;
      msgSucatear: string;
    };
    regrasModelos: Array<Record<string, unknown>>;
    regrasManutencao: Array<{
      id: string;
      modelo: string;
      categoria: string;
      peca: string;
      km: number;
    }>;
    centrosCusto: Array<{
      id: string;
      nome: string;
      descricao: string;
      ativo: boolean;
      regrasPneus: Record<string, unknown>;
      regrasModelos: Array<Record<string, unknown>>;
      regrasManutencao: Array<{
        id: string;
        modelo: string;
        categoria: string;
        peca: string;
        km: number;
      }>;
      kmAlertaPreventiva: number;
    }>;
  };
  vehicles: Array<{
    id: string;
    placa: string;
    uf: string;
    modelo: string;
    categoria: string;
    eixos: number;
    kmAtual: number;
    kmBase: number;
    status: string;
    renavam: string | null;
    chassi: string | null;
    centroCustoId: string | null;
  }>;
  maintenances: Array<{
    id: string;
    osNumero: string;
    veiculoId: string;
    tipo: string;
    categoria: string;
    peca: string;
    km: number;
    descricao: string;
    fornecedor: string;
    data: string;
    valor: number;
    integrarFinanceiro: boolean;
  }>;
  rejectNextVehicleWith422: boolean;
}

async function setupStatefulFixture(page: Page, baseURL: string) {
  const origin = new URL(baseURL).origin;
  await page.context().addCookies([
    { name: 'fw_session', value: 'fixture', url: origin },
    { name: 'fw_csrf', value: 'csrf-fixture', url: origin },
  ]);

  const state: MockState = {
    company: {
      nomeEmpresa: 'Frota Homologação LTDA',
      cnpj: '12.345.678/0001-99',
      logoUrl: '',
      regrasPneus: {
        kmEstocar: 40000,
        kmRecapar: 75000,
        kmSucatear: 130000,
        alertaProximidadeKm: 5000,
        msgEstocar: '',
        msgRecapar: '',
        msgSucatear: '',
      },
      regrasModelos: [],
      regrasManutencao: [],
      centrosCusto: [
        {
          id: 'cc-pesada',
          nome: 'Operação Pesada',
          descricao: 'Carretas e cavalos rodoviários',
          ativo: true,
          regrasPneus: {
            kmEstocar: 40000,
            kmRecapar: 75000,
            kmSucatear: 130000,
            alertaProximidadeKm: 5000,
            msgEstocar: '',
            msgRecapar: '',
            msgSucatear: '',
          },
          regrasModelos: [],
          regrasManutencao: [],
          kmAlertaPreventiva: 500,
        },
      ],
    },
    vehicles: [
      {
        id: 'veh-1',
        placa: 'OPG-2469',
        uf: 'MG',
        modelo: 'Volvo FH 540',
        categoria: 'Cavalo Mecânico',
        eixos: 3,
        kmAtual: 61000,
        kmBase: 50000,
        status: 'Operando',
        renavam: '00639884962',
        chassi: '9BWZZZ377VT004251',
        centroCustoId: 'cc-pesada',
      },
    ],
    maintenances: [
      {
        id: 'm-legacy',
        osNumero: 'OS-2026-0001',
        veiculoId: 'veh-1',
        tipo: 'Preventiva',
        categoria: 'Motor',
        peca: 'Troca de óleo',
        km: 50000,
        descricao: 'Troca de óleo do motor',
        fornecedor: 'Oficina Central',
        data: '2026-11-10',
        valor: 900,
        integrarFinanceiro: false,
      },
    ],
    rejectNextVehicleWith422: false,
  };

  let seq = 10;

  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (!url.pathname.startsWith('/api/')) return route.continue();

    const method = route.request().method();
    const p = url.pathname;

    if (p.endsWith('/auth/me')) {
      return route.fulfill({
        json: {
          user: {
            id: 'usr-admin',
            nome: 'Daniel Admin',
            email: 'admin@managerwise.test',
            papel: 'ADMIN',
            tenantId: 'tenant-1',
            nomeEmpresa: state.company.nomeEmpresa,
            capabilities: DEMO_ADMIN_CAPABILITIES,
          },
        },
      });
    }

    if (p.endsWith('/bootstrap')) {
      return route.fulfill({
        json: {
          company: state.company,
          vehicles: state.vehicles,
          tires: [],
          maintenances: state.maintenances,
          fines: [],
          fuelings: [],
          trips: [],
          custosFixos: [],
          contas: [],
          pagamentos: [],
          preventiveList: [],
          tireAlerts: [],
        },
      });
    }

    if (p.endsWith('/dashboard/preferencias')) {
      return route.fulfill({
        json: { config: DASHBOARD_PRESETS.visao_executiva.config, revision: 1, isDefault: false },
      });
    }

    if (p.endsWith('/dashboard/centros-custo')) {
      const totals = {
        despesas: state.maintenances.reduce((s, m) => s + m.valor, 0),
        faturamento: 5000,
        resultado: 5000 - state.maintenances.reduce((s, m) => s + m.valor, 0),
        quantidadeVeiculos: state.vehicles.length,
      };
      return route.fulfill({
        json: {
          periodo: url.searchParams.get('periodo') || '2026-11',
          centrosCusto: [],
          semCentroCusto: { ...totals, despesas: 0, faturamento: 0 },
          totais: totals,
          totaisEmpresa: totals,
          descricaoCriterio: 'Consolidado',
        },
      });
    }

    if (p === '/api/veiculos' && method === 'POST') {
      const body = route.request().postDataJSON();
      if (state.rejectNextVehicleWith422) {
        state.rejectNextVehicleWith422 = false;
        return route.fulfill({
          status: 422,
          json: {
            detail: [
              {
                type: 'value_error',
                loc: ['renavam'],
                msg: 'RENAVAM inválido. Confira o número informado no documento do veículo.',
              },
            ],
            fieldErrors: {
              renavam: 'RENAVAM inválido. Confira o número informado no documento do veículo.',
            },
          },
        });
      }
      const created = {
        id: `veh-${++seq}`,
        ...body,
      };
      state.vehicles.push(created);
      return route.fulfill({ status: 201, json: created });
    }

    if (p === '/api/preventivas/regras' && method === 'POST') {
      const body = route.request().postDataJSON();
      const created = { id: `rm-${++seq}`, ...body };
      state.company.regrasManutencao.push(created);
      return route.fulfill({ status: 201, json: created });
    }

    const prevPutMatch = p.match(/^\/api\/preventivas\/regras\/([^/]+)$/);
    if (prevPutMatch && method === 'PUT') {
      const id = prevPutMatch[1];
      const body = route.request().postDataJSON();
      state.company.regrasManutencao = state.company.regrasManutencao.map((r) =>
        r.id === id ? { ...r, ...body } : r
      );
      return route.fulfill({ json: { id, ...body } });
    }

    const ccPrevPostMatch = p.match(/^\/api\/centros-custo\/([^/]+)\/regras-preventivas$/);
    if (ccPrevPostMatch && method === 'POST') {
      const ccId = ccPrevPostMatch[1];
      const body = route.request().postDataJSON();
      const created = { id: `ccm-${++seq}`, ...body };
      const cc = state.company.centrosCusto.find((c) => c.id === ccId);
      if (cc) cc.regrasManutencao.push(created);
      return route.fulfill({ status: 201, json: created });
    }

    const ccPrevPutMatch = p.match(/^\/api\/centros-custo\/([^/]+)\/regras-preventivas\/([^/]+)$/);
    if (ccPrevPutMatch && method === 'PUT') {
      const [, ccId, ruleId] = ccPrevPutMatch;
      const body = route.request().postDataJSON();
      const cc = state.company.centrosCusto.find((c) => c.id === ccId);
      if (cc) {
        cc.regrasManutencao = cc.regrasManutencao.map((r) =>
          r.id === ruleId ? { ...r, ...body } : r
        );
      }
      return route.fulfill({ json: { id: ruleId, ...body } });
    }

    if (p === '/api/manutencoes' && method === 'POST') {
      const body = route.request().postDataJSON();
      const created = {
        id: `m-${++seq}`,
        osNumero: body.osNumero || `OS-2026-00${seq}`,
        ...body,
      };
      state.maintenances.unshift(created);
      return route.fulfill({ status: 201, json: created });
    }

    const maintPatchMatch = p.match(/^\/api\/manutencoes\/([^/]+)$/);
    if (maintPatchMatch && method === 'PATCH') {
      const id = maintPatchMatch[1];
      const body = route.request().postDataJSON();
      state.maintenances = state.maintenances.map((m) => (m.id === id ? { ...m, ...body } : m));
      return route.fulfill({ json: state.maintenances.find((m) => m.id === id) });
    }

    return route.fulfill({ json: [] });
  });

  return state;
}

test.describe('Validação global e categoria Outros serviços', () => {
  test('exibe erros por campo, preserva dados e limpa erro após correção (cliente e HTTP 422)', async ({
    page,
    baseURL,
  }) => {
    const state = await setupStatefulFixture(page, baseURL!);
    await page.goto('/veiculos');

    await page.getByRole('button', { name: 'Cadastrar veículo' }).click();
    const modal = page.getByRole('dialog');
    await expect(modal).toBeVisible();

    // Preenche múltiplos campos inválidos (RENAVAM com DV errado e Chassi muito curto)
    await modal.locator('input[name="placa"]').fill('XYZ-9876');
    await modal.locator('input[name="categoria"]').fill('Cavalo Mecânico');
    await modal.locator('input[name="modelo"]').fill('Scania R 450');
    await modal.locator('input[name="renavam"]').fill('00639884963');
    await modal.locator('input[name="chassi"]').fill('123');

    await modal.getByRole('button', { name: 'Salvar veículo' }).click();

    // Modal permanece aberto, dados preservados, borda vermelha e mensagens específicas
    await expect(modal).toBeVisible();
    await expect(modal.locator('input[name="placa"]')).toHaveValue('XYZ-9876');
    await expect(modal.locator('input[name="modelo"]')).toHaveValue('Scania R 450');
    await expect(modal.locator('input[name="renavam"]')).toHaveAttribute('aria-invalid', 'true');
    await expect(modal.locator('input[name="chassi"]')).toHaveAttribute('aria-invalid', 'true');
    await expect(
      modal.getByText('RENAVAM inválido. Confira o número informado no documento do veículo.')
    ).toBeVisible();
    await expect(modal.getByText(/Chassi\/VIN deve conter de 5 a 30/)).toBeVisible();

    // Foco posicionado no primeiro campo inválido (RENAVAM)
    await expect(modal.locator('input[name="renavam"]')).toBeFocused();

    // Corrige os campos e verifica limpeza imediata dos erros
    await modal.locator('input[name="renavam"]').fill('00639884962');
    await modal.locator('input[name="chassi"]').fill('9BWZZZ377VT004252');
    await expect(modal.locator('input[name="renavam"]')).not.toHaveAttribute('aria-invalid', 'true');
    await expect(modal.locator('input[name="chassi"]')).not.toHaveAttribute('aria-invalid', 'true');

    // Simula rejeição HTTP 422 estruturada do backend: preserva dados e destaca campo
    state.rejectNextVehicleWith422 = true;
    await modal.getByRole('button', { name: 'Salvar veículo' }).click();
    await expect(modal).toBeVisible();
    await expect(modal.locator('input[name="placa"]')).toHaveValue('XYZ-9876');
    await expect(modal.locator('input[name="renavam"]')).toHaveAttribute('aria-invalid', 'true');
    await expect(
      modal.getByText('RENAVAM inválido. Confira o número informado no documento do veículo.')
    ).toBeVisible();

    // Novo envio válido conclui e fecha o modal
    await modal.locator('input[name="renavam"]').fill('12345678900');
    await modal.getByRole('button', { name: 'Salvar veículo' }).click();
    await expect(modal).toBeHidden();
    await expect(page.getByText('XYZ-9876').first()).toBeVisible();
  });

  test('cadastra e edita preventivas e manutenções em Outros serviços (global e Centro de Custo), filtra e persiste após reload', async ({
    page,
    baseURL,
  }) => {
    await setupStatefulFixture(page, baseURL!);
    await page.goto('/malha-pneus');

    // 1. Centro de Custo: clareza do campo "Modelo do veículo (opcional)" + cadastro/edição em Outros serviços
    await page.getByRole('button', { name: 'Editar' }).first().click();
    const ccPreventiveForm = page.locator('#config-centros form').nth(2);
    await expect(ccPreventiveForm.getByText('Modelo do veículo (opcional)')).toBeVisible();

    await ccPreventiveForm.locator('select[name="categoria"]').selectOption('Outros serviços');
    await ccPreventiveForm
      .locator('input[name="peca"]')
      .fill('Lavagem geral de cabine e chassi');
    await ccPreventiveForm.locator('input[name="km"]').fill('10000');
    await ccPreventiveForm.getByRole('button', { name: 'Adicionar preventiva' }).click();
    await expect(page.getByText('Lavagem geral de cabine e chassi')).toBeVisible();

    // Edita a regra do Centro de Custo
    await page.getByRole('button', { name: 'Editar preventiva Lavagem geral de cabine e chassi' }).click();
    await ccPreventiveForm.locator('input[name="km"]').fill('12000');
    await ccPreventiveForm.getByRole('button', { name: 'Salvar preventiva' }).click();
    await expect(page.getByText('Outros serviços · 12.000 km')).toBeVisible();

    // 2. Regra preventiva global em Outros serviços
    const globalPrevForm = page.locator('#config-preventivas form');
    await globalPrevForm.locator('select[name="modelo"]').selectOption('Volvo FH 540');
    await globalPrevForm.locator('select[name="categoria"]').selectOption('Outros serviços');
    await globalPrevForm.locator('input[name="peca"]').fill('Higienização interna');
    await globalPrevForm.locator('input[name="km"]').fill('8000');
    await globalPrevForm.getByRole('button', { name: 'Adicionar limite' }).click();
    await expect(page.locator('#config-preventivas table').getByText('Outros serviços')).toBeVisible();
    await expect(page.locator('#config-preventivas table').getByText('Higienização interna')).toBeVisible();

    // 3. Persistência após atualização da página
    await page.reload();
    await expect(page.locator('#config-preventivas table').getByText('Outros serviços')).toBeVisible();
    await expect(page.locator('#config-preventivas table').getByText('Higienização interna')).toBeVisible();

    // 4. Registro e edição de manutenção em Outros serviços + filtro por categoria
    await page.goto('/custos-multas?aba=maintenances');
    await page.getByRole('button', { name: 'Lançar manutenção' }).click();
    const maintModal = page.getByRole('dialog');
    await maintModal.locator('select[name="veiculoId"]').selectOption('veh-1');
    await maintModal.locator('select[name="categoria"]').selectOption('Outros serviços');
    await maintModal.locator('input[name="km"]').fill('61000');
    await maintModal.locator('input[name="peca"]').fill('Lavagem geral de cabine e chassi');
    await maintModal.locator('input[name="descricao"]').fill('Lavagem completa e lubrificação');
    await maintModal.locator('input[name="fornecedor"]').fill('Lava-Jato Rodoviário');
    await maintModal.locator('input[name="valor"]').fill('420');
    await maintModal.getByRole('button', { name: 'Salvar manutenção' }).click();
    await expect(maintModal).toBeHidden();

    // Verifica exibição na listagem e compatibilidade com registro anterior (Motor)
    await expect(page.getByText('Lavagem completa e lubrificação')).toBeVisible();
    await expect(page.getByText('Troca de óleo do motor')).toBeVisible();

    // Filtra por "Outros serviços"
    const catFilter = page.getByLabel('Filtrar manutenções por categoria');
    await catFilter.selectOption('Outros serviços');
    await expect(page.getByText('Lavagem completa e lubrificação')).toBeVisible();
    await expect(page.getByText('Troca de óleo do motor')).toBeHidden();

    // Edita o registro em Outros serviços
    await page.getByRole('button', { name: 'Editar' }).first().click();
    const editModal = page.getByRole('dialog');
    await editModal.locator('input[name="descricao"]').fill('Lavagem completa + higienização');
    await editModal.getByRole('button', { name: 'Salvar alterações' }).click();
    await expect(editModal).toBeHidden();
    await expect(page.getByText('Lavagem completa + higienização')).toBeVisible();

    // Persistência após reload
    await page.reload();
    await expect(page.getByText('Lavagem completa + higienização')).toBeVisible();

    // 5. Inclusão correta nos indicadores/relatórios do Dashboard
    await page.goto('/');
    await expect(page.getByText('Outros serviços').first()).toBeVisible();
  });
});
