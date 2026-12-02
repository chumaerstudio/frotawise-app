import { expect, test } from '@playwright/test';
import { dashboardFixture } from './dashboardFixture';
import { DASHBOARD_PRESETS } from '../../src/components/dashboard/presets';

test.describe('Dashboard com API local simulada', () => {
  test.beforeEach(async ({ page, baseURL }) => {
    await dashboardFixture(page, baseURL!);
  });

  test('a roda atravessa o estado vazio e os limites de uma tabela rolável', async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 650 });
    await page.route('**/dashboard/preferencias', route => route.fulfill({
      json: { config: DASHBOARD_PRESETS.visao_executiva.config, revision: 1 },
    }));
    await page.route('**/dashboard/centros-custo?**', route => {
      const totals = { faturamento: 100, despesas: 50, resultado: 50, quantidadeVeiculos: 1 };
      return route.fulfill({ json: { totais: totals, totaisEmpresa: totals, semCentroCusto: totals,
        centrosCusto: Array.from({ length: 35 }, (_, i) => ({ ...totals, id: String(i), nome: 'Centro ' + i, ativo: true })) } });
    });
    await page.goto('/');
    const inner = page.locator('[data-widget-id="cost_center_financial"] .ef-widget-scroll');
    await expect(inner.getByText('Centro 20', { exact: true })).toBeAttached();
    await inner.hover();
    const offset = await page.evaluate(() => scrollY);
    await page.mouse.wheel(0, 125);
    await expect.poll(() => inner.evaluate(el => el.scrollTop)).toBeGreaterThan(0);
    expect(await page.evaluate(() => scrollY)).toBe(offset);
    await inner.evaluate(el => { el.scrollTop = el.scrollHeight; });
    await page.mouse.wheel(0, 160);
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(offset);
    await inner.evaluate(el => { el.scrollTop = 0; });
    await inner.hover();
    const beforeUp = await page.evaluate(() => scrollY);
    await page.mouse.wheel(0, -150);
    await expect.poll(() => page.evaluate(() => scrollY)).toBeLessThan(beforeUp);

    await page.unroute('**/dashboard/preferencias');
    await page.reload();
    const empty = page.locator('.ef-priority-clear');
    await page.evaluate(() => scrollTo(0, 0));
    await empty.hover();
    const before = await page.evaluate(() => scrollY);
    await page.mouse.wheel(0, 175);
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(before);
  });

  for (const browserTheme of ['light', 'dark'] as const) {
    for (const appTheme of ['light', 'dark'] as const) {
      test(`tema do aplicativo ${appTheme} e navegador ${browserTheme}`, async ({ page }) => {
        await page.emulateMedia({ colorScheme: browserTheme });
        await page.addInitScript(theme => localStorage.setItem('ecofrota_v3_theme', JSON.stringify(theme)), appTheme);
        await page.goto('/');
        const select = page.getByLabel('Período de competência');
        await expect(select).toBeVisible();
        await expect(page.locator('html')).toHaveCSS('color-scheme', appTheme);
        await expect(select.locator('option').first()).toHaveCSS('background-color', appTheme === 'dark' ? 'rgb(14, 27, 46)' : 'rgb(255, 255, 255)');
        await expect(select.locator('option').first()).toHaveCSS('color', appTheme === 'dark' ? 'rgb(232, 239, 249)' : 'rgb(14, 34, 64)');
        await select.focus();
        const before = await select.inputValue();
        await page.keyboard.press('ArrowDown');
        await expect(select).not.toHaveValue(before);
        await page.getByLabel('Alternar tema claro/escuro').click();
        await expect(page.locator('html')).toHaveAttribute('data-theme', appTheme === 'dark' ? 'light' : 'dark');
      });
    }
  }

  test('primeira pintura já usa a preferência salva antes de carregar o React', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('ecofrota_v3_theme', '"dark"'));
    await page.emulateMedia({ colorScheme: 'light' });
    await page.route('**/_next/static/**/*.js*', route => route.abort());
    await page.goto('/login');
    await expect(page.locator('html')).toHaveCSS('color-scheme', 'dark');
  });

  test('arraste e redimensionamento persistem o que foi exibido sem consultar a API', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    await expect(page.locator('[data-widget-id="monthly_operating_cost"]')).toContainText('1.500,50');
    await page.getByTestId('btn-personalizar-dashboard').click();
    const widget = page.locator('[data-widget-id="fleet_operating"]');
    const item = widget.locator('..');
    const requests: string[] = [];
    page.on('request', r => { if (r.url().includes('/api/dashboard/')) requests.push(r.url()); });
    const drag = async (selector: string, dx: number, dy: number) => {
      const handle = item.locator(selector);
      await handle.scrollIntoViewIfNeeded();
      const box = (await handle.boundingBox())!;
      const x = box.x + box.width / 2, y = box.y + box.height / 2;
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x + dx, y + dy, { steps: 12 });
      await page.mouse.up();
    };
    const style = () => item.evaluate(el => [el.style.transform, el.style.width, el.style.height]);
    const original = await style();
    await drag('.ef-widget-drag-handle', 190, 75);
    await expect.poll(async () => (await style())[0]).not.toBe(original[0]);
    await drag('.react-resizable-handle-se', 100, 76);
    await expect.poll(async () => (await style())[2]).not.toBe(original[2]);
    const final = await style();
    expect(requests).toEqual([]);
    await page.getByTestId('btn-salvar-dashboard').click();
    await expect(page.getByTestId('btn-personalizar-dashboard')).toBeVisible();
    await page.reload();
    await expect.poll(style).toEqual(final);
  });

  test('ordem mobile sobrevive ao salvamento e preserva o desktop', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    await page.getByTestId('btn-personalizar-dashboard').click();
    const initial = DASHBOARD_PRESETS.padrao.config;
    const id = initial.widgets[1];
    const trigger = page.locator(`[data-widget-id="${id}"] .ef-row-actions-trigger`);
    await trigger.focus();
    await page.keyboard.press('Enter');
    const up = page.getByRole('menuitem', { name: 'Mover para cima' });
    await expect(up).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(trigger).toBeFocused();
    const saved = page.waitForRequest(r => r.method() === 'PUT' && r.url().includes('/dashboard/preferencias'));
    await page.getByTestId('btn-salvar-dashboard').click();
    expect((await saved).postDataJSON().config.layouts.lg).toEqual(initial.layouts.lg);
    await expect(page.getByTestId('btn-personalizar-dashboard')).toBeVisible();
    await page.reload();
    await expect(page.locator('.ef-dash-mobile-item article').first()).toHaveAttribute('data-widget-id', id);
  });

  test('troca rápida de competência e centro mantém o consolidado associado à consulta', async ({ page }) => {
    await page.goto('/');
    const kpi = page.locator('[data-widget-id="monthly_operating_cost"]');
    await expect(kpi).toContainText('1.500,50');
    let release!: () => void;
    const pending = new Promise<void>(resolve => { release = resolve; });
    await page.route('**/dashboard/centros-custo?**', async route => {
      const url = new URL(route.request().url());
      if (!url.searchParams.has('centroCustoId')) await pending;
      const totals = { despesas: url.searchParams.has('centroCustoId') ? 678 : 321, faturamento: 0, resultado: 0, quantidadeVeiculos: 0 };
      await route.fulfill({ json: { totais: totals, totaisEmpresa: totals, centrosCusto: [], semCentroCusto: totals } });
    });
    try {
      await page.getByLabel('Período de competência').selectOption({ index: 1 });
      await expect(kpi.getByRole('status')).toBeVisible();
      await expect(kpi).not.toContainText('1.500,50');
      await page.locator('#dashboard-centro-custo').selectOption('sul');
      await expect(kpi).toContainText('678,00');
    } finally { release(); }
    await expect(kpi).toContainText('678,00');
  });

  test('catálogo, modelo em rascunho, bloqueio de gravação e layout após recarga', async ({ page }) => {
    await page.goto('/');
    await page.getByTestId('btn-personalizar-dashboard').click();
    const add = page.getByTestId('btn-adicionar-widgets');
    await add.click();
    const catalog = page.getByRole('dialog', { name: 'Catálogo de widgets' });
    await expect(catalog).toBeVisible();
    await expect(page.locator('body')).toHaveCSS('overflow', 'hidden');
    await catalog.getByRole('searchbox').fill('manutencao');
    await expect(catalog.locator('.ef-catalog-item').first()).toBeVisible();
    await page.keyboard.press('Control+k');
    const search = page.getByRole('dialog', { name: 'Buscar na frota' });
    await expect(search).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(search).toHaveCount(0);
    await expect(catalog.getByRole('searchbox')).toBeFocused();
    await expect(page.locator('body')).toHaveCSS('overflow', 'hidden');
    await page.keyboard.press('Escape');
    await expect(catalog).toHaveCount(0);
    await expect(add).toBeFocused();
    await page.getByRole('button', { name: 'Modelos', exact: true }).click();
    await page.getByRole('button', { name: /Visão executiva/ }).click();
    await expect(page.locator('[data-widget-id="expenses_by_vehicle"]')).toBeVisible();
    let release!: () => void;
    const pending = new Promise<void>(resolve => { release = resolve; });
    await page.route('**/dashboard/preferencias', async route => {
      if (route.request().method() === 'PUT') {
        expect(route.request().headers()['if-match']).toBe('W/"rev-1"');
        expect(route.request().postDataJSON().expectedRevision).toBe(1);
        await pending;
      }
      await route.fallback();
    });
    try {
      await page.getByTestId('btn-salvar-dashboard').click();
      await expect(add).toBeDisabled();
      await expect(page.getByRole('button', { name: 'Modelos', exact: true })).toBeDisabled();
      await expect(page.locator('.ef-widget-editbar button').first()).toBeDisabled();
    } finally { release(); }
    await expect(page.getByTestId('btn-personalizar-dashboard')).toBeVisible();
    const geometry = () => page.locator('.ef-rgl-item-wrap').evaluateAll(nodes =>
      nodes.map(node => [(node as HTMLElement).style.transform, (node as HTMLElement).style.width, (node as HTMLElement).style.height]));
    const saved = await geometry();
    await page.reload();
    await expect(page.locator('[data-widget-id="expenses_by_vehicle"]')).toBeVisible();
    await expect.poll(geometry).toEqual(saved);
  });

  for (const [width, height] of [[360, 800], [390, 844], [768, 1024], [1024, 768], [1366, 768], [1440, 900], [1920, 1080]]) {
    test(`grade e catálogo em ${width} × ${height}`, async ({ page }, info) => {
      await page.setViewportSize({ width, height });
      await page.goto('/');
      await expect(page.locator('[data-widget-id]')).toHaveCount(6);
      await expect.poll(() => page.locator('[data-widget-id]').evaluateAll(nodes =>
        nodes.every(node => { const box = node.getBoundingClientRect(); return box.left >= 0 && box.right <= innerWidth + 1; }))).toBe(true);
      if (width < 640) await expect(page.locator('.ef-dash-mobile-item')).toHaveCount(6);
      for (const theme of ['light', 'dark']) {
        if (theme === 'dark') await page.getByLabel('Alternar tema claro/escuro').click();
        await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
        await page.screenshot({ path: info.outputPath(theme + '.png'), animations: 'disabled' });
      }
      await page.getByTestId('btn-personalizar-dashboard').click();
      await page.getByTestId('btn-adicionar-widgets').click();
      await expect(page.getByRole('dialog')).toBeInViewport();
    });
  }
});

test('gesto de toque sobre texto do widget vazio continua a rolagem', async ({ page, baseURL, browserName }) => {
  test.skip(browserName !== 'chromium', 'Injeção de gesto nativo via CDP.');
  await dashboardFixture(page, baseURL!);
  await page.setViewportSize({ width: 390, height: 844 });
  const cdp = await page.context().newCDPSession(page);
  try {
    // Ativar toque antes de carregar o documento. O layout de teste inclui
    // widgets abaixo do estado vazio para garantir espaço real de rolagem.
    await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true });
    await page.route('**/dashboard/preferencias', route => route.fulfill({
      json: { config: DASHBOARD_PRESETS.gestao_operacional.config, revision: 1 },
    }));
    await page.goto('/');
    const empty = page.locator('.ef-priority-clear');
    await expect(empty).toBeVisible();
    await empty.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
    const box = (await empty.boundingBox())!;
    const before = await page.evaluate(() => ({
      y: window.scrollY,
      max: document.scrollingElement!.scrollHeight - window.innerHeight,
    }));
    expect(before.max - before.y).toBeGreaterThan(100);
    const x = Math.round(box.x + box.width / 2);
    const y = Math.round(box.y + box.height / 2);
    expect(await empty.evaluate((el, point) => el.contains(document.elementFromPoint(point.x, point.y)), { x, y })).toBe(true);
    await cdp.send('Input.synthesizeScrollGesture', {
      x, y, yDistance: -150, speed: 400, gestureSourceType: 'touch', preventFling: true,
    });
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(before.y);
  } finally {
    await cdp.detach();
  }
});

test('mobile compacto mantém ordem, conteúdo e edição linear', async ({ page, baseURL }) => {
  await dashboardFixture(page, baseURL!);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  const stack = page.locator('.ef-dash-mobile-stack');
  await expect(stack).toHaveClass(/is-compact/);
  const first = page.locator('[data-widget-id="fleet_operating"]');
  const second = page.locator('[data-widget-id="operational_pending"]');
  await expect.poll(async () => {
    const a = await first.boundingBox(), b = await second.boundingBox();
    return !!a && !!b && Math.abs(a.y - b.y) < 2 && a.x < b.x;
  }).toBe(true);
  await expect(page.locator('[data-widget-id="monthly_operating_cost"]')).toContainText('1.500,50');
  await expect(page.locator('.ef-priority-clear')).toBeVisible();
  await expect(page.locator('[data-widget-id="operational_priorities"] .ef-widget-scroll')).toHaveCSS('overflow-y', 'visible');
  await page.getByTestId('btn-personalizar-dashboard').click();
  await expect(stack).not.toHaveClass(/is-compact/);
  await expect(page.locator('[data-widget-id]')).toHaveCount(6);
});

for (const [papel, access] of [['ADMIN', true], ['DIRETOR', true], ['OPERADOR', true], ['OPERADOR', false]] as const) {
  test(`entrada de ${papel} com acesso ${access}`, async ({ baseURL, page }) => {
    await dashboardFixture(page, baseURL!, papel, access);
    const requests: string[] = [];
    page.on('request', r => { if (r.url().includes('/api/dashboard/')) requests.push(r.url()); });
    await page.goto('/');
    if (access) await expect(page.getByTestId('dashboard-grid')).toBeVisible();
    else {
      await expect(page).toHaveURL(/\/veiculos/);
      await expect(page.getByTestId('dashboard-grid')).toHaveCount(0);
      expect(requests).toEqual([]);
    }
  });
}
