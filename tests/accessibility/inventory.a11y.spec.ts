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

test.describe('acessibilidade do inventário', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/inventory');
    await expect(page.getByRole('heading', { level: 1, name: 'Inventário de componentes' })).toBeVisible();
  });

  test('não apresenta violações WCAG A/AA detectáveis pelo axe', async ({ page }) => {
    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();

    expect(results.violations, formatViolations(results.violations)).toEqual([]);
  });

  test('oferece skip link funcional para navegação por teclado', async ({ page }) => {
    const skipLink = page.getByRole('link', { name: 'Pular para o conteúdo' });
    await skipLink.focus();
    await expect(skipLink).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.locator('#koba-main-content')).toBeFocused();
  });

  test('mantém alvos de navegação de pelo menos 48px no mobile', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });

    for (const link of await page.locator('.koba-header__link').all()) {
      const box = await link.boundingBox();
      expect(box?.height).toBeGreaterThanOrEqual(48);
    }
  });

  test('preserva seleção e foco no modo de cores forçadas', async ({ page }) => {
    await page.emulateMedia({ forcedColors: 'active' });
    const selectedFilter = page.locator('[data-inventory-availability="all"]');

    await selectedFilter.focus();

    await expect(selectedFilter).toHaveAttribute('aria-pressed', 'true');
    await expect(selectedFilter).toBeFocused();
    expect(await selectedFilter.evaluate((element) => getComputedStyle(element).outlineStyle)).not.toBe(
      'none'
    );
  });
});
