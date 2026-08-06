import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const formatViolations = (
  violations: Awaited<ReturnType<AxeBuilder['analyze']>>['violations']
): string =>
  violations
    .map(
      ({ help, id, nodes }) =>
        `${id}: ${help}\n${nodes.map(({ target }) => `  - ${target.join(' ')}`).join('\n')}`
    )
    .join('\n');

const contextSummary = (page: Page) =>
  page.getByRole('region', { name: 'Origem ativa e acesso ao ambiente' });

const openEnvironment = async (page: Page): Promise<void> => {
  await contextSummary(page)
    .getByRole('link', { name: 'Ambiente e origem' })
    .click();
  await expect(page).toHaveURL(/\/context$/);
  await expect(
    page.getByRole('heading', { level: 2, name: 'Ambiente do componente' })
  ).toBeVisible();
};

const returnToValidation = async (page: Page): Promise<void> => {
  await page.getByRole('link', { name: 'Voltar para a validação' }).click();
  await expect(page.locator('.koba-wc-compare')).toBeVisible();
};

test.describe('ambiente global de validação', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/compare/button');
    await expect(page.locator('.koba-wc-compare')).toBeVisible();
  });

  test('aplica idioma nos hosts, mantém o shell em pt-BR e persiste no retorno', async ({
    page
  }) => {
    await openEnvironment(page);
    const environment = page.getByRole('region', { name: 'Ambiente do componente' });
    await environment
      .getByRole('combobox', { name: 'Idioma do componente' })
      .selectOption('es');

    await expect(page).toHaveURL('http://localhost:9000/context');
    await expect(page.locator('html')).toHaveAttribute('lang', 'pt-BR');
    await expect(page.locator('html')).toHaveAttribute('data-koba-locale', 'es');
    await expect(environment).toContainText('apenas lang');
    expect(
      await page.evaluate(() => history.state.kobaContext.returnUrl)
    ).toContain('env=');

    await returnToValidation(page);
    for (const runtime of ['wc', 'react', 'angular']) {
      const host = page.locator(`.koba-compare__pane--${runtime} tgr-button`);
      await expect(host).toHaveAttribute('lang', 'es');
      await expect(host).toHaveAttribute('data-koba-locale', 'es');
    }
    await expect(page.getByRole('button', { name: 'Verificar' })).toBeDisabled();
    await expect.poll(() => new URL(page.url()).searchParams.get('env')).toContain('"locale":"es"');
  });

  test('aplica marca e tema no contrato atual e no legado', async ({ page }) => {
    await openEnvironment(page);
    const environment = page.getByRole('region', { name: 'Ambiente do componente' });
    await environment.getByRole('combobox', { name: 'Marca' }).selectOption('clube-smiles');
    await environment.getByRole('checkbox', { name: 'Tema escuro' }).check();

    await expect(page.locator('html')).toHaveAttribute('data-brand', 'clube-smiles');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(page.locator('body')).toHaveAttribute('data-tgr-brand', 'clube-smiles');
    await expect(page.locator('body')).toHaveAttribute('data-tgr-mode', 'dark');

    await returnToValidation(page);
    const stages = page.locator(
      '.koba-wc-compare__stage, .koba-react-compare__stage, .koba-angular-compare__stage'
    );
    await expect(stages).toHaveCount(3);
    const backgrounds = await stages.evaluateAll((nodes) =>
      nodes.map((node) => getComputedStyle(node).backgroundColor)
    );
    backgrounds.forEach((background) => expect(background).not.toBe('rgb(250, 250, 252)'));
    await expect(page).toHaveURL(/env=/);
  });

  test('recompõe as panes e bloqueia evidência fora do escopo', async ({ page }) => {
    await openEnvironment(page);
    await page
      .getByRole('region', { name: 'Runtimes da comparação' })
      .getByRole('checkbox', { name: 'React' })
      .uncheck();
    await returnToValidation(page);

    await expect(page.locator('.koba-compare__pane--react')).toBeHidden();
    await expect(page.locator('.koba-compare__pane--wc')).toBeVisible();
    await expect(page.locator('.koba-compare__pane--angular')).toBeVisible();
    await expect(page.locator('.koba-compare__panes')).toHaveAttribute(
      'data-koba-runtime-count',
      '2'
    );
    await expect(page.getByRole('button', { name: 'Verificar' })).toBeDisabled();
    await expect(page.locator('[data-verify-scope]')).toContainText('Ajuste o ambiente');
  });

  test('mostra doze colunas somente nos stages sem interceptar interação', async ({
    page
  }) => {
    await openEnvironment(page);
    await page
      .getByRole('region', { name: 'Ambiente do componente' })
      .getByRole('checkbox', { name: 'Grid' })
      .check();
    await returnToValidation(page);

    const overlays = page.locator('.koba-grid-overlay');
    await expect(overlays).toHaveCount(3);
    for (let index = 0; index < 3; index += 1) {
      await expect(overlays.nth(index).locator('.koba-grid-overlay__column')).toHaveCount(12);
      expect(
        await overlays.nth(index).evaluate((element) => ({
          hidden: element.getAttribute('aria-hidden'),
          pointerEvents: getComputedStyle(element).pointerEvents
        }))
      ).toEqual({ hidden: 'true', pointerEvents: 'none' });
    }
    await expect(page.locator('.koba-header .koba-grid-overlay')).toHaveCount(0);
    await page.locator('.koba-compare__pane--wc tgr-button').click();
  });

  test('explica e desabilita wrapper indisponível no manifesto', async ({ page }) => {
    await page.route('**/koba-manifest.json', async (route) => {
      const response = await route.fetch();
      const manifest = (await response.json()) as {
        components: Array<{
          key: string;
          runtimes: Record<string, { available: boolean; reason?: string }>;
        }>;
      };
      const button = manifest.components.find((component) => component.key === 'button')!;
      button.runtimes.react.available = false;
      button.runtimes.react.reason = 'Wrapper React ausente no artefato.';
      await route.fulfill({
        response,
        contentType: 'application/json',
        body: JSON.stringify(manifest)
      });
    });
    await page.reload();
    await openEnvironment(page);

    const react = page
      .getByRole('region', { name: 'Runtimes da comparação' })
      .getByRole('checkbox', { name: 'React' });
    await expect(react).toBeDisabled();
    await expect(react.locator('..')).toContainText('Wrapper React ausente no artefato.');

    await returnToValidation(page);
    await expect(page.locator('.koba-compare__pane--react')).toBeHidden();
    await expect(page.getByRole('button', { name: 'Verificar' })).toBeDisabled();
  });

  test('preserva o ambiente na navegação sem carregar estado transitório', async ({
    page
  }) => {
    await openEnvironment(page);
    await page
      .getByRole('region', { name: 'Ambiente do componente' })
      .getByRole('combobox', { name: 'Marca' })
      .selectOption('smiles');
    await returnToValidation(page);
    await page.locator('.koba-compare-panel__summary').click();
    await page.locator('[data-compare-prop="label"]').fill('Estado transitório');
    await expect.poll(() => new URL(page.url()).searchParams.get('state')).not.toBeNull();

    const inventoryLink = page.getByRole('link', { name: 'Inventário' });
    await expect(inventoryLink).toHaveAttribute('href', /env=/);
    await expect(inventoryLink).not.toHaveAttribute('href', /state=/);
    await inventoryLink.click();
    const target = new URL(page.url());
    expect(target.pathname).toBe('/inventory');
    expect(target.searchParams.get('env')).toContain('"brand":"smiles"');
    expect(target.searchParams.get('state')).toBeNull();
  });

  test('reflui os controles em 320px e mantém foco visível sem movimento', async ({
    page
  }) => {
    await page.setViewportSize({ width: 320, height: 720 });
    await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' });
    await page.reload();
    await openEnvironment(page);
    const theme = page
      .getByRole('region', { name: 'Ambiente do componente' })
      .getByRole('checkbox', { name: 'Tema escuro' });

    await theme.focus();
    await expect(theme).toBeFocused();
    expect(
      await theme.evaluate((input) => getComputedStyle(input.closest('label')!).outlineStyle)
    ).not.toBe('none');
    expect(
      await theme.evaluate((input) =>
        getComputedStyle(input.parentElement!.querySelector('.koba-context-switch__track')!)
          .transitionDuration
      )
    ).toBe('0s');
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= document.documentElement.clientWidth
      )
    ).toBe(true);
  });

  test('não apresenta violações WCAG A/AA no estado padrão e alternativo', async ({
    page
  }) => {
    await openEnvironment(page);
    const environment = page.getByRole('region', { name: 'Ambiente do componente' });
    const defaultResults = await new AxeBuilder({ page })
      .include('#koba-context-main')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(defaultResults.violations, formatViolations(defaultResults.violations)).toEqual([]);

    await environment.getByRole('combobox', { name: 'Marca' }).selectOption('smiles');
    await environment
      .getByRole('combobox', { name: 'Idioma do componente' })
      .selectOption('es');
    await environment.getByRole('checkbox', { name: 'Tema escuro' }).check();
    await environment.getByRole('checkbox', { name: 'Grid' }).check();
    const alternateResults = await new AxeBuilder({ page })
      .include('#koba-context-main')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(alternateResults.violations, formatViolations(alternateResults.violations)).toEqual([]);
  });
});
