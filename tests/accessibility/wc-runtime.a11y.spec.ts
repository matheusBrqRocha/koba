import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

const formatViolations = (
  violations: Awaited<ReturnType<AxeBuilder['analyze']>>['violations']
): string =>
  violations
    .map(
      ({ help, id, nodes }) =>
        `${id}: ${help}\n${nodes.map(({ target }) => `  - ${target.join(' ')}`).join('\n')}`
    )
    .join('\n');

test.describe('runtime Web Component pura', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/wc/button');
    await expect(page.getByRole('heading', { level: 1, name: /Button/ })).toBeVisible();
    await expect(page.getByText('Execução direta no navegador')).toBeVisible();
    await expect(page.locator('tgr-button')).toBeVisible();
  });

  test('atualiza propriedades e observa Custom Events sem wrapper', async ({ page }) => {
    const labelControl = page.locator('[data-compare-prop="label"]');
    const component = page.locator('tgr-button');

    await labelControl.fill('Comprar agora');
    await expect
      .poll(() => component.evaluate((host) => (host as HTMLElement & { label?: string }).label))
      .toBe('Comprar agora');

    await component.click();
    await expect(page.locator('[data-last-event]')).toContainText('tgrClick');
    await expect(page.locator('[data-event-counter]')).toContainText('×1');

    await page.getByRole('button', { name: 'Limpar eventos' }).click();
    await expect(page.getByText('Nenhum evento disparado ainda.')).toBeVisible();
  });

  test('não apresenta violações WCAG A/AA detectáveis pelo axe', async ({ page }) => {
    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();

    expect(results.violations, formatViolations(results.violations)).toEqual([]);
  });

  test('empilha controles abaixo da bancada no mobile sem overflow horizontal', async ({
    page
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.reload();
    await expect(page.locator('.koba-wc__layout')).toHaveCSS('grid-template-columns', '350px');

    const dimensions = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth
    }));
    expect(dimensions.scrollWidth).toBeLessThanOrEqual(dimensions.clientWidth);
  });
});
