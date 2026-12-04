import { expect, test, type Page } from '@playwright/test';
import { dashboardFixture } from './dashboardFixture';
import { INITIAL_COMPANY, INITIAL_TIRES } from '../../src/services/pneusService';
import { INITIAL_VEHICLES } from '../../src/services/veiculosService';

async function fixture(page: Page, url: string) {
  await dashboardFixture(page, url);
  const vehicle = { ...INITIAL_VEHICLES[0] };
  const tires = Array.from({ length: 10 }, (_, index) => ({ ...INITIAL_TIRES[0], id: 'stock-' + index,
    fogo: String(index + 1), kmTotal: 200, classificacao: 'Estocar', veiculoAtualId: '', posicaoAtual: '', reformas: [], historicoVeiculos: [] }));
  await page.route('**/api/bootstrap/shell', route => route.fulfill({ json: {
    company: INITIAL_COMPANY, vehicles: [vehicle], tireAlerts: [], stockTiresCount: 10, totalTiresCount: 10,
  } }));
  return { vehicle, tires };
}
const pagination = (page = 1) => ({ page, pageSize: 25, totalItems: 26, totalPages: 2, hasNext: page === 1, hasPrev: page > 1 });
const summary = { totalRegistros: 26, totalFiltrado: 26, valorTotal: 1200, valorTotalGeral: 1200,
  preventivas: 1, corretivas: 0, totalMensalVigente: 0 };

test('antecipa abas de custos, preserva carregamento e ajusta a tabela ao notebook', async ({ page, baseURL }, info) => {
  await fixture(page, baseURL!);
  const counts: string[] = [];
  let releaseFines!: () => void;
  const waitFines = new Promise<void>(resolve => { releaseFines = resolve; });
  await page.route('**/api/*/paginado?**', async route => {
    const url = new URL(route.request().url());
    counts.push(url.pathname + '?' + url.searchParams.get('page'));
    if (url.pathname === '/api/multas/paginado') await waitFines;
    await new Promise(resolve => setTimeout(resolve, 200));
    const maintenance = { id: 'm', veiculoId: 'v1', veiculoPlaca: 'OPG-2469', tipo: 'Preventiva',
      categoria: 'Motor', data: '2026-12-04', km: 184500, osNumero: 'OS-001', descricao: 'Inspeção preventiva e troca de filtros conforme plano do fabricante', fornecedor: 'Oficina demonstrativa', valor: 1200 };
    await route.fulfill({ json: { items: url.pathname.includes('manutencoes') ? [maintenance] : [], summary,
      pagination: pagination(Number(url.searchParams.get('page'))), facets: { categorias: ['Motor'] } } });
  });
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto('/custos-multas');
  await expect(page.getByRole('status', { name: 'Carregando manutenções…' })).toBeVisible();
  await expect(page.getByText('OS-001', { exact: true })).toBeVisible();
  await expect.poll(() => counts.filter(c => c.endsWith('/multas/paginado?1')).length).toBe(1);
  expect(await page.locator('.ef-maint-table').evaluate(el => el.parentElement!.scrollWidth <= el.parentElement!.clientWidth)).toBe(true);
  await page.screenshot({ path: info.outputPath('manutencoes-notebook.png') });
  await page.getByLabel('Alternar tema claro/escuro').click();
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.locator('.ef-maint-table').evaluate(el => el.parentElement!.scrollWidth <= el.parentElement!.clientWidth)).toBe(true);
  await page.screenshot({ path: info.outputPath('manutencoes-mobile-escuro.png') });
  await page.getByRole('tab', { name: /^Multas/ }).click();
  await expect(page.getByRole('status', { name: 'Carregando multas…' })).toBeVisible();
  releaseFines();
  await expect(page.getByRole('status', { name: 'Carregando multas…' })).toHaveCount(0);
  await expect.poll(() => counts.filter(c => c.includes('custos-fixos/paginado')).length).toBe(1);
  expect(counts.filter(c => c.endsWith('/multas/paginado?1')).length).toBe(1);
});

test('formulário original adiciona dez montagens locais e salva um único lote com KM individual', async ({ page, baseURL }, info) => {
  const { vehicle, tires } = await fixture(page, baseURL!);
  let mounted: typeof tires = [];
  let available = [...tires];
  let revision = 'base';
  let payload: { operacoes: Array<{ pneuId: string; posicao: string; kmRodados: number; obs: string }>; kmVeiculo: number; expectedRevision: string } | undefined;
  await page.route('**/api/pneus/chassi/**', route => route.fulfill({ json: { veiculo: vehicle, chassisRevision: revision, montados: mounted, disponiveis: available } }));
  await page.route('**/api/pneus/montagem-lote', async route => {
    payload = route.request().postDataJSON();
    expect(payload!.expectedRevision).toBe('base');
    mounted = payload!.operacoes.map(op => ({ ...tires.find(t => t.id === op.pneuId)!, classificacao: 'Rodando',
      veiculoAtualId: vehicle.id, posicaoAtual: op.posicao, kmTotal: 200 + op.kmRodados }));
    available = [];
    vehicle.kmAtual = payload!.kmVeiculo;
    revision = 'confirmed';
    await route.fulfill({ json: { veiculo: vehicle, chassisRevision: revision, pneusAtualizados: mounted, totalOperacoes: mounted.length } });
  });
  await page.goto('/pneus');
  await expect(page.locator('.ef-tire-stock-tray .tire')).toHaveCount(10);
  for (let i = 0; i < 10; i++) {
    await page.locator('.ef-tire-stock-tray .tire').first().click();
    await page.getByRole('button', { name: /^Posição vaga:/ }).first().click();
    const modal = page.getByRole('dialog');
    await expect(modal).toBeVisible();
    await modal.locator('[name="actionKmInput"]').fill(String(300 + i));
    await modal.locator('[name="actionObsInput"]').fill('Conferido ' + i);
    await modal.getByRole('button', { name: 'Confirmar', exact: true }).click();
    await expect(modal).toHaveCount(0);
    expect(payload).toBeUndefined();
  }
  await expect(page.locator('.ef-batch-item-pill')).toHaveCount(10);
  await page.getByRole('button', { name: 'Editar movimentação do pneu #1', exact: true }).click();
  await expect(page.locator('[name="actionKmInput"]')).toHaveValue('300');
  await page.locator('[name="actionKmInput"]').fill('350');
  await page.getByRole('dialog').getByRole('button', { name: 'Confirmar', exact: true }).click();
  await page.screenshot({ path: info.outputPath('lote-revisado.png') });
  await page.getByRole('button', { name: 'Salvar configuração', exact: true }).click();
  await expect.poll(() => payload?.operacoes.length).toBe(10);
  expect(payload!.operacoes[0]).toMatchObject({ kmRodados: 150, obs: 'Conferido 0' });
  await expect(page.locator('.ef-batch-item-pill')).toHaveCount(0);
  await expect(page.locator('.ef-chassis-preview .tire')).toHaveCount(10);
});

test('Financeiro antecipa as situações e a próxima página com as chaves da consulta real', async ({ page, baseURL }, info) => {
  await fixture(page, baseURL!);
  const calls: string[] = [];
  let releaseLate!: () => void;
  const late = new Promise<void>(resolve => { releaseLate = resolve; });
  await page.route('**/api/financeiro/**', async route => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/lancamentos')) calls.push(url.searchParams.get('situacao') + ':' + url.searchParams.get('page'));
    if (url.searchParams.get('q') === 'late') await late;
    const summary = Object.fromEntries(['totalAPagar','totalAVencer','totalVencido','totalPago','totalLancamentos',
      'qtdAVencer','qtdVencidos','qtdPagos','qtdVenceHoje','totalVenceHoje','qtdProximos7Dias','totalProximos7Dias',
      'faturamentoViagens','qtdViagensPeriodo','despesasManuaisViagens','despesasFinanceiras','resultadoFinanceiro',
      'valorFiltrado','totalViagens','faturamentoTotal','despesasTotal','saldoTotal'].map(key => [key, 0]));
    await new Promise(resolve => setTimeout(resolve, 80));
    await route.fulfill({ json: { items: [], pagination: pagination(Number(url.searchParams.get('page'))),
      summary: { ...summary, totalAPagar: url.searchParams.get('q') === 'late' ? 9999 : 100, periodo: 'todos', periodosDisponiveis: ['2026-12'], resumoPorCategoria: [] } } });
  });
  const errors: string[] = [];
  page.on('pageerror', err => errors.push(err.message));
  await page.goto('/financeiro');
  for (const status of ['a_vencer', 'vencidos', 'pagos', 'todos']) {
    await expect.poll(() => calls.includes(status + ':1')).toBe(true);
  }
  await expect.poll(() => calls.includes('a_vencer:2')).toBe(true);
  const before = calls.length;
  await page.getByRole('tab', { name: /^Pagos/ }).first().click();
  await expect(page.getByText('Carregando lançamentos…', { exact: true })).toHaveCount(0);
  expect(calls.filter(call => call === 'pagos:1')).toHaveLength(1);
  console.log('Financeiro', { requestsBeforeSwitch: before, firstPages: calls.filter(call => call.endsWith(':1')) });
  const started = page.waitForRequest(request => request.url().includes('/financeiro/lancamentos') && new URL(request.url()).searchParams.get('q') === 'late');
  await page.getByRole('searchbox', { name: 'Buscar lançamentos financeiros' }).fill('late');
  await started;
  await page.getByRole('searchbox', { name: 'Buscar lançamentos financeiros' }).fill('');
  await expect(page.getByText('R$ 100,00', { exact: true }).first()).toBeVisible();
  const delivered = page.waitForResponse(response => response.url().includes('/financeiro/lancamentos') && new URL(response.url()).searchParams.get('q') === 'late');
  releaseLate();
  await delivered;
  await expect(page.getByText('R$ 9.999,00', { exact: true })).toHaveCount(0);
  await page.screenshot({ path: info.outputPath('financeiro-prefetch.png') });
  expect(errors).toEqual([]);
});

test('retirada apresenta a distância automática sem requisitar uma operação individual', async ({ page, baseURL }, info) => {
  const { vehicle, tires } = await fixture(page, baseURL!);
  vehicle.kmAtual = 211573;
  const tire = { ...tires[0], kmTotal: 0, veiculoAtualId: vehicle.id, posicaoAtual: 'E1-DIR',
    classificacao: 'Rodando', hodometroInstalacaoKm: 201573,
    historicoVeiculos: [{ id: 'mount', tipo: 'Mount', veiculoId: vehicle.id,
      hodometroInstalacaoKm: 201573, kmVeiculo: 201573, kmInicial: 0, kmFinal: 0, kmRodados: 0 }] };
  await page.route('**/api/pneus/chassi/**', route => route.fulfill({ json: { veiculo: vehicle, chassisRevision: 'base', montados: [tire], disponiveis: [] } }));
  let individualWrites = 0;
  page.on('request', request => { if (request.method() === 'POST' && request.url().endsWith('/operacao')) individualWrites++; });
  await page.goto('/pneus');
  await page.locator('.ef-chassis-preview .tire').first().click();
  await page.getByRole('button', { name: 'Retirar pneu (lote)', exact: true }).click();
  const modal = page.getByRole('dialog');
  await expect(modal.getByText('Hodômetro de referência · 201.573 km')).toBeVisible();
  await expect(modal.getByText('Distância percorrida · 10.000 km')).toBeVisible();
  await expect(modal.getByText('KM após a movimentação · 10.000 km')).toBeVisible();
  await page.screenshot({ path: info.outputPath('retirada-automatica.png'), animations: 'disabled' });
  await modal.getByRole('button', { name: 'Confirmar', exact: true }).click();
  await expect(page.locator('.ef-batch-item-pill')).toHaveCount(1);
  expect(individualWrites).toBe(0);
});


test('rodízio local usa Move, preserva os formulários e persiste após recarga', async ({ page, baseURL }, info) => {
  const { vehicle, tires } = await fixture(page, baseURL!);
  vehicle.kmAtual = 211573;
  let mounted = tires.slice(0, 2).map((tire, index) => ({ ...tire, kmTotal: 0, veiculoAtualId: vehicle.id,
    classificacao: 'Rodando', posicaoAtual: index ? 'E1-ESQ' : 'E1-DIR', hodometroInstalacaoKm: 201573,
    historicoVeiculos: [{ id: 'mount-' + index, tipo: 'Mount', veiculoId: vehicle.id, hodometroInstalacaoKm: 201573,
      kmVeiculo: 201573, kmRodados: 0 }] }));
  await page.route('**/api/pneus/chassi/**', route => route.fulfill({ json: { veiculo: vehicle, chassisRevision: 'base', montados: mounted, disponiveis: [] } }));
  let saves = 0;
  await page.route('**/api/pneus/montagem-lote', async route => {
    saves++;
    const body = route.request().postDataJSON();
    expect(body.operacoes).toHaveLength(2);
    expect(body.operacoes.every((op: { tipo: string }) => op.tipo === 'Move')).toBe(true);
    mounted = mounted.map(tire => ({ ...tire, posicaoAtual: body.operacoes.find((op: { pneuId: string }) => op.pneuId === tire.id).posicao, kmTotal: 10000 }));
    await route.fulfill({ json: { veiculo: vehicle, chassisRevision: 'saved', pneusAtualizados: mounted, totalOperacoes: 2 } });
  });
  const tire = (fogo: string) => page.locator('.ef-chassis-preview .tire').filter({ has: page.locator('b', { hasText: new RegExp('^' + fogo + '$') }) });
  const move = async (slot: string) => {
    await tire('1').click();
    await page.getByRole('button', { name: /^Posição vaga:/ }).filter({ hasText: slot }).click();
    const modal = page.getByRole('dialog');
    await expect(modal.getByRole('heading', { name: /Mover/ })).toBeVisible();
    await modal.locator('[name="actionObsInput"]').fill('Rodízio conferido');
    await modal.getByRole('button', { name: 'Confirmar', exact: true }).click();
  };
  await page.goto('/pneus');
  await move('E2-DE');
  await expect(page.locator('.ef-batch-item-pill')).toContainText('Mover');
  await page.getByRole('button', { name: 'Cancelar alterações', exact: true }).click();
  await expect(page.locator('.ef-batch-item-pill')).toHaveCount(0);
  await move('E2-DE');
  await move('E2-DI');
  await expect(page.locator('.ef-batch-item-pill')).toHaveCount(1);
  await page.getByRole('button', { name: 'Editar movimentação do pneu #1', exact: true }).click();
  await expect(page.locator('[name="actionObsInput"]')).toHaveValue('Rodízio conferido');
  await page.getByRole('dialog').getByRole('button', { name: 'Confirmar', exact: true }).click();
  await tire('1').click();
  await tire('2').click();
  await page.getByRole('dialog').getByRole('button', { name: /Confirmar/ }).click();
  await expect(page.locator('.ef-batch-item-pill')).toHaveCount(2);
  await expect(page.locator('.ef-batch-item-pill').first()).toContainText('Trocar posições');
  expect(saves).toBe(0);
  await page.screenshot({ path: info.outputPath('rodizio-rascunho.png'), animations: 'disabled' });
  await page.getByRole('button', { name: 'Salvar configuração', exact: true }).click();
  await expect.poll(() => saves).toBe(1);
  await expect(page.locator('.ef-batch-item-pill')).toHaveCount(0);
  await page.reload();
  await expect(tire('1')).toContainText('10.000 km');
});
