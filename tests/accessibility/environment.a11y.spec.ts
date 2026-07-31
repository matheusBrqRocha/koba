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

test.describe('ambiente global de validação', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/compare/button');
    await expect(
      page.getByRole('region', { name: 'Ambiente de validação' })
    ).toBeVisible();
    await expect(page.locator('.koba-wc-compare')).toBeVisible();
  });

  test('aplica locale nos hosts sem alterar o idioma do shell e persiste na URL', async ({
    page
  }) => {
    const environment = page.getByRole('region', {
      name: 'Ambiente de validação'
    });

    await environment
      .getByRole('combobox', { name: 'Locale do componente' })
      .selectOption('es');

    await expect(page.locator('html')).toHaveAttribute('lang', 'pt-BR');
    await expect(page.locator('html')).toHaveAttribute('data-koba-locale', 'es');
    for (const runtime of ['wc', 'react', 'angular']) {
      const host = page.locator(`.koba-compare__pane--${runtime} tgr-button`);
      await expect(host).toHaveAttribute('lang', 'es');
      await expect(host).toHaveAttribute('data-koba-locale', 'es');
    }
    await expect(environment.locator('[data-locale-support-badge]')).toHaveText(
      'lang apenas'
    );
    await expect(page.getByRole('button', { name: 'Verificar' })).toBeDisabled();
    await expect
      .poll(() => {
        const raw = new URL(page.url()).searchParams.get('env');
        return raw ? JSON.parse(raw) : null;
      })
      .toMatchObject({ version: 3, locale: 'es' });

    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('lang', 'pt-BR');
    await expect(page.locator('html')).toHaveAttribute('data-koba-locale', 'es');
  });

  test('aplica marca e tema no contrato atual, no legado e na URL', async ({
    page
  }) => {
    const environment = page.getByRole('region', {
      name: 'Ambiente de validação'
    });
    await environment.getByRole('combobox', { name: 'Marca' }).selectOption('clube-smiles');
    await environment.getByRole('checkbox', { name: 'Tema escuro' }).check();

    await expect(page.locator('html')).toHaveAttribute('data-brand', 'clube-smiles');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(page.locator('body')).toHaveAttribute('data-tgr-brand', 'clube-smiles');
    await expect(page.locator('body')).toHaveAttribute('data-tgr-mode', 'dark');
    const stages = page.locator(
      '.koba-wc-compare__stage, .koba-react-compare__stage, .koba-angular-compare__stage'
    );
    await expect(stages).toHaveCount(3);
    const stageBackgrounds = await stages.evaluateAll((elements) =>
      elements.map((stage) => getComputedStyle(stage).backgroundColor)
    );
    expect(stageBackgrounds).toHaveLength(3);
    stageBackgrounds.forEach((background) =>
      expect(background).not.toBe('rgb(250, 250, 252)')
    );
    await expect
      .poll(() => new URL(page.url()).searchParams.get('env'))
      .toContain('"brand":"clube-smiles"');
    await expect(environment.getByRole('status')).toContainText(
      'Ambiente atualizado'
    );
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-brand', 'clube-smiles');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  });

  test('recompõe as panes e bloqueia evidência Anemoi fora do escopo', async ({
    page
  }) => {
    const environment = page.getByRole('region', {
      name: 'Ambiente de validação'
    });
    await environment.getByRole('checkbox', { name: 'React' }).uncheck();

    await expect(page.locator('.koba-compare__pane--react')).toBeHidden();
    await expect(page.locator('.koba-compare__pane--wc')).toBeVisible();
    await expect(page.locator('.koba-compare__pane--angular')).toBeVisible();
    await expect(page.locator('.koba-compare__panes')).toHaveAttribute(
      'data-koba-runtime-count',
      '2'
    );
    await expect(page.getByRole('button', { name: 'Verificar' })).toBeDisabled();
    await expect(page.locator('[data-verify-scope]')).toContainText(
      'Ajuste o ambiente'
    );
  });

  test('mostra doze colunas somente nos stages sem interceptar interação', async ({
    page
  }) => {
    await page
      .getByRole('region', { name: 'Ambiente de validação' })
      .getByRole('checkbox', { name: 'Grid' })
      .check();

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
    expect(
      await overlays.first().evaluate((element) => {
        const style = getComputedStyle(element);
        return {
          columnGap: style.columnGap,
          paddingLeft: style.paddingLeft
        };
      })
    ).toEqual({ columnGap: '24px', paddingLeft: '0px' });
    await page.setViewportSize({ width: 800, height: 900 });
    expect(
      await overlays.first().evaluate((element) => {
        const style = getComputedStyle(element);
        return {
          columnGap: style.columnGap,
          paddingLeft: style.paddingLeft
        };
      })
    ).toEqual({ columnGap: '16px', paddingLeft: '40px' });
    await page.setViewportSize({ width: 1440, height: 900 });
    expect(
      await overlays.first().evaluate((element) => getComputedStyle(element).paddingLeft)
    ).toBe('0px');
    await page.locator('.koba-compare__pane--wc tgr-button').click();
  });

  test('bloqueia o Anemoi quando um wrapper preferido está indisponível no manifesto', async ({
    page
  }) => {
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

    await expect(page.locator('.koba-compare__pane--react')).toBeHidden();
    await expect(
      page.getByRole('checkbox', { name: /React/ })
    ).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Verificar' })).toBeDisabled();
    await expect(page.locator('[data-verify-scope]')).toContainText(
      'Ajuste o ambiente'
    );
  });

  test('preserva o ambiente na navegação e não carrega state em outra tela', async ({
    page
  }) => {
    const environment = page.getByRole('region', {
      name: 'Ambiente de validação'
    });
    await environment.getByRole('combobox', { name: 'Marca' }).selectOption('smiles');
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

  test('usa diálogo no mobile, retorna foco e não cria overflow horizontal', async ({
    page
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.reload();
    const configure = page.getByRole('button', {
      name: 'Configurar ambiente'
    });
    expect(
      (await page
        .getByRole('region', { name: 'Ambiente de validação' })
        .boundingBox())?.height
    ).toBeLessThanOrEqual(90);
    await configure.click();
    const dialog = page.getByRole('dialog', { name: 'Ambiente de validação' });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('combobox', { name: 'Marca' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(configure).toBeFocused();

    const dimensions = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth
    }));
    expect(dimensions.scrollWidth).toBeLessThanOrEqual(dimensions.clientWidth);
    expect((await configure.boundingBox())?.height).toBeGreaterThanOrEqual(48);
  });

  test('mantém a barra compacta e todos os controles acessíveis em 1200px', async ({
    page
  }) => {
    await page.setViewportSize({ width: 1200, height: 900 });
    await page.reload();
    const configure = page.getByRole('button', {
      name: 'Configurar ambiente'
    });
    await expect(configure).toBeVisible();
    await configure.click();
    const dialog = page.getByRole('dialog', {
      name: 'Ambiente de validação'
    });
    await expect(dialog.getByRole('combobox', { name: 'Viewport' })).toBeVisible();
    await expect(dialog.getByRole('checkbox', { name: 'Angular' })).toBeVisible();

    const dimensions = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth
    }));
    expect(dimensions.scrollWidth).toBeLessThanOrEqual(dimensions.clientWidth);
  });

  test('alterna entre layout compacto e inline exatamente em 1440px', async ({
    page
  }) => {
    await page.setViewportSize({ width: 1439, height: 900 });
    const configure = page.getByRole('button', {
      name: 'Configurar ambiente'
    });
    await expect(configure).toBeVisible();
    await configure.click();
    await expect(
      page.getByRole('button', { name: 'Fechar configurações' })
    ).toBeFocused();

    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(configure).toBeHidden();
    await expect(
      page
        .getByRole('region', { name: 'Ambiente de validação' })
        .getByRole('combobox', { name: 'Locale do componente' })
    ).toBeVisible();
    await expect(
      page
        .getByRole('region', { name: 'Ambiente de validação' })
        .getByRole('combobox', { name: 'Marca' })
    ).toBeFocused();
    const localeLayout = await page.evaluate(() => {
      const select = document.querySelector<HTMLSelectElement>(
        '#koba-environment select[name="locale"]'
      )!;
      const label = document.getElementById('koba-environment-locale-label')!;
      const inner = document.querySelector<HTMLElement>(
        '.koba-environment__inner'
      )!;
      const form = document.querySelector<HTMLFormElement>(
        '.koba-environment-form'
      )!;
      const angular = form.querySelector<HTMLElement>(
        '[data-environment-runtime="angular"]'
      )!;
      return {
        selectWidth: select.getBoundingClientRect().width,
        labelClientWidth: label.clientWidth,
        labelScrollWidth: label.scrollWidth,
        formClientWidth: form.clientWidth,
        formScrollWidth: form.scrollWidth,
        angularRight: angular.getBoundingClientRect().right,
        innerRight: inner.getBoundingClientRect().right
      };
    });
    expect(localeLayout.selectWidth).toBeGreaterThanOrEqual(220);
    expect(localeLayout.labelScrollWidth).toBeLessThanOrEqual(
      localeLayout.labelClientWidth
    );
    expect(localeLayout.formScrollWidth).toBeLessThanOrEqual(
      localeLayout.formClientWidth
    );
    expect(localeLayout.angularRight).toBeLessThanOrEqual(
      localeLayout.innerRight
    );
    const dimensions = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth
    }));
    expect(dimensions.scrollWidth).toBeLessThanOrEqual(dimensions.clientWidth);
  });

  test('empilha duas runtimes em 320px sem reduzir cada pane pela metade', async ({
    page
  }) => {
    await page.setViewportSize({ width: 320, height: 720 });
    await page.reload();
    await page.getByRole('button', { name: 'Configurar ambiente' }).click();
    const dialog = page.getByRole('dialog', { name: 'Ambiente de validação' });
    await dialog.getByRole('checkbox', { name: 'React' }).uncheck();
    await dialog.getByRole('button', { name: 'Fechar configurações' }).click();

    const boxes = await page
      .locator('.koba-compare__pane:not([hidden])')
      .evaluateAll((panes) =>
        panes.map((pane) => {
          const box = pane.getBoundingClientRect();
          return { top: box.top, width: box.width };
        })
      );
    expect(boxes).toHaveLength(2);
    expect(boxes[0].top).toBeLessThan(boxes[1].top);
    boxes.forEach(({ width }) => expect(width).toBeGreaterThan(250));

    const dimensions = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth
    }));
    expect(dimensions.scrollWidth).toBeLessThanOrEqual(dimensions.clientWidth);
  });

  test('restaura ambiente por popstate e anuncia a mudança', async ({ page }) => {
    await page.evaluate(() => {
      const url = new URL(window.location.href);
      url.searchParams.set(
        'env',
        JSON.stringify({
          version: 1,
          brand: 'smiles',
          theme: 'dark',
          grid: false,
          runtimes: ['wc', 'angular']
        })
      );
      history.pushState({ source: 'test' }, '', url);
      window.dispatchEvent(new PopStateEvent('popstate', { state: history.state }));
    });

    await expect(page.locator('html')).toHaveAttribute('data-brand', 'smiles');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(page.locator('.koba-compare__pane--react')).toBeHidden();
    await expect(
      page.getByRole('region', { name: 'Ambiente de validação' }).getByRole('status')
    ).toContainText('Ambiente restaurado');
  });

  test('mantém foco visível em switches e remove movimento quando solicitado', async ({
    page
  }) => {
    await page.emulateMedia({
      forcedColors: 'active',
      reducedMotion: 'reduce'
    });
    const theme = page
      .getByRole('region', { name: 'Ambiente de validação' })
      .getByRole('checkbox', { name: 'Tema escuro' });
    await theme.focus();
    await expect(theme).toBeFocused();
    expect(
      await theme.evaluate(
        (input) => getComputedStyle(input.closest('label')!).outlineStyle
      )
    ).not.toBe('none');
    expect(
      await theme.evaluate(
        (input) =>
          getComputedStyle(
            input.parentElement!.querySelector(
              '.koba-environment-switch__track'
            )!
          ).transitionDuration
      )
    ).toBe('0s');
  });

  test('não apresenta violações WCAG A/AA no estado padrão e no alternativo', async ({
    page
  }) => {
    const environment = page.getByRole('region', {
      name: 'Ambiente de validação'
    });
    const defaultResults = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(
      defaultResults.violations,
      formatViolations(defaultResults.violations)
    ).toEqual([]);

    await environment.getByRole('combobox', { name: 'Marca' }).selectOption('smiles');
    await environment
      .getByRole('combobox', { name: 'Locale do componente' })
      .selectOption('es');
    await environment.getByRole('checkbox', { name: 'Tema escuro' }).check();
    await environment.getByRole('checkbox', { name: 'Grid' }).check();
    const alternateResults = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(
      alternateResults.violations,
      formatViolations(alternateResults.violations)
    ).toEqual([]);
  });
});
