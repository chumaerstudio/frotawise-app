import { test, expect, type Page } from '@playwright/test';
import { dashboardFixture } from './dashboardFixture';
import { INITIAL_VEHICLES, INITIAL_MAINTENANCES } from '../../src/services/veiculosService';
import { tmpdir } from 'os';
import { join } from 'path';

async function withFleet(page: Page) {
  await page.route('**/api/bootstrap', route => route.fulfill({ json: {
    company: { nomeEmpresa: 'Frota de teste', centrosCusto: [] }, vehicles: INITIAL_VEHICLES,
    maintenances: INITIAL_MAINTENANCES, fines: [], tires: [], fuelings: [], preventiveList: [], tireAlerts: [],
  } }));
}

test('inspeção local do dashboard', async ({ page, baseURL, browserName }) => {
  test.skip(!process.env.INSPECT_STAGE || browserName !== 'chromium', 'Amostragem manual com DevTools Protocol.');
  test.setTimeout(120_000);
  await dashboardFixture(page, baseURL!);
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.addInitScript(() => {
    let commits = 0;
    let renderMs = 0;
    Object.assign(window, { __REACT_DEVTOOLS_GLOBAL_HOOK__: {
      renderers: new Map(), supportsFiber: true, inject: () => 1, onCommitFiberRoot: (_id: number, root: { current: { actualDuration?: number } }) => {
        commits++;
        renderMs += root.current.actualDuration ?? 0;
      },
      onCommitFiberUnmount: () => {}, onPostCommitFiberRoot: () => {},
    }, readCommits: () => commits, readRenderMs: () => renderMs });
  });
  const errors: string[] = [];
  page.on('pageerror', err => errors.push(err.message));
  await page.goto('/');
  const grid = page.getByTestId('dashboard-grid');
  await expect(grid).toBeVisible({ timeout: 60_000 });
  await page.waitForTimeout(1200);
  await page.screenshot({ path: join(tmpdir(), 'managerwise-' + process.env.INSPECT_STAGE + '.png') });
  const target = page.locator('[data-widget-id="operational_priorities"] .ef-widget-scroll');
  await target.hover();
  const start = await page.evaluate(() => scrollY);
  await page.mouse.wheel(0, 260);
  await page.waitForTimeout(350);
  console.log('wheelDelta', await page.evaluate(() => scrollY) - start);
  await page.evaluate(() => scrollTo(0, 0));
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  const toggle = page.getByRole('button', { name: 'Minimizar menu lateral' });
  await toggle.focus();
  console.log(await page.evaluate(async () => {
    const target = document.activeElement as HTMLButtonElement;
    const commits = () => (window as unknown as { readCommits(): number }).readCommits();
    const times = window as unknown as { readRenderMs(): number };
    const initial = commits();
    const initialMs = times.readRenderMs();
    const long: number[] = [];
    const observer = new PerformanceObserver(list => long.push(...list.getEntries().map(e => e.duration)));
    observer.observe({ type: 'longtask' });
    const start = performance.now();
    let last = start;
    const frames: number[] = [];
    target.click();
    await new Promise<void>(done => {
      const frame = (t: number) => {
        frames.push(t - last); last = t;
        if (t - start < 700) requestAnimationFrame(frame); else done();
      };
      requestAnimationFrame(frame);
    });
    observer.disconnect();
    frames.sort((a,b) => a-b);
    return { commits: commits()-initial, reactRenderMs: times.readRenderMs()-initialMs, p95Ms: frames[Math.floor(frames.length*.95)], long };
  }));
  await withFleet(page);
  await page.reload();
  // Exercise a real chart without counting network waits or data changes.
  await page.getByTestId('btn-personalizar-dashboard').click();
  await page.getByRole('button', { name: 'Modelos', exact: true }).click();
  await page.getByRole('button', { name: /Visão executiva/ }).click();
  const chart = page.locator('[data-widget-id="expenses_by_vehicle"]');
  const item = chart.locator('..');
  await chart.scrollIntoViewIfNeeded();
  await expect(chart.locator('.recharts-surface').first()).toBeVisible();
  for (const [operation, selector, dx, dy] of [
    ['drag', '.ef-widget-drag-handle', 90, 55], ['resize', '.react-resizable-handle-se', 90, 75]
  ] as const) {
    const handle = item.locator(selector);
    await handle.scrollIntoViewIfNeeded();
    const box = (await handle.boundingBox())!;
    const x = box.x + box.width / 2, y = box.y + box.height / 2;
    const metrics = async () => page.evaluate(() => {
      const stats = window as unknown as { readCommits(): number; readRenderMs(): number };
      return [stats.readCommits(), stats.readRenderMs()];
    });
    const before = await metrics();
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + dx, y + dy, { steps: 12 });
    await page.mouse.up();
    await page.waitForTimeout(300);
    const after = await metrics();
    console.log(operation, { commits: after[0] - before[0], reactRenderMs: after[1] - before[1] });
  }
  expect(errors).toEqual([]);
});

test('inspeção visual dos módulos com registros locais', async ({ page, baseURL }, info) => {
  test.setTimeout(150_000);
  await dashboardFixture(page, baseURL!);
  await withFleet(page);
  const errors: string[] = [];
  page.on('pageerror', err => errors.push(err.message));
  for (const path of ['/login', '/veiculos', '/pneus', '/viagens', '/financeiro', '/malha-pneus']) {
    await page.goto(path);
    await expect(page.locator('h1').first()).toBeVisible();
    if (path !== '/login') {
      await expect(page.locator('main [aria-busy="true"]')).toHaveCount(0);
      await page.getByLabel('Alternar tema claro/escuro').click();
    }
    await page.screenshot({ path: info.outputPath(path.slice(1) + '.png'), animations: 'disabled' });
  }
  expect(errors).toEqual([]);
});
