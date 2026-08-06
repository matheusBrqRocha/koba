import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

const selectViewport = async (
  page: import('@playwright/test').Page,
  viewport: 'mobile' | 'tablet' | 'desktop' | 'fluid'
): Promise<void> => {
  await page
    .getByRole('region', { name: 'Origem ativa e acesso ao ambiente' })
    .getByRole('link', { name: 'Ambiente e origem' })
    .click();
  await page.getByRole('combobox', { name: 'Viewport' }).selectOption(viewport);
  await page.getByRole('link', { name: 'Voltar para a validação' }).click();
  if (viewport === 'fluid') {
    await expect(page.locator('#koba-viewport-frame')).toHaveCount(0);
  } else if (await page.locator('#koba-viewport').isVisible()) {
    const labels = {
      mobile: 'Mobile',
      tablet: 'Tablet',
      desktop: 'Desktop'
    } as const;
    await expect(page.locator('[data-viewport-status]')).toContainText(
      `${labels[viewport]} ·`,
      { timeout: 10_000 }
    );
    await expect(page.locator('[data-viewport-status]')).toContainText(
      'aplicado',
      { timeout: 10_000 }
    );
  }
};

const selectLocale = async (
  page: import('@playwright/test').Page,
  locale: 'pt-BR' | 'en-US' | 'es'
): Promise<void> => {
  await page
    .getByRole('region', { name: 'Origem ativa e acesso ao ambiente' })
    .getByRole('link', { name: 'Ambiente e origem' })
    .click();
  await page
    .getByRole('combobox', { name: 'Idioma do componente' })
    .selectOption(locale);
  await page.getByRole('link', { name: 'Voltar para a validação' }).click();
  await expect(
    page.frameLocator('#koba-viewport-frame').locator('html')
  ).toHaveAttribute('data-koba-locale', locale, { timeout: 10_000 });
};

const selectBrand = async (
  page: import('@playwright/test').Page,
  brand: 'gol' | 'smiles' | 'clube-smiles'
): Promise<void> => {
  await page
    .getByRole('region', { name: 'Origem ativa e acesso ao ambiente' })
    .getByRole('link', { name: 'Ambiente e origem' })
    .click();
  await page.getByRole('combobox', { name: 'Marca' }).selectOption(brand);
  await page.getByRole('link', { name: 'Voltar para a validação' }).click();
  await expect(
    page.frameLocator('#koba-viewport-frame').locator('body')
  ).toHaveAttribute('data-tgr-brand', brand, { timeout: 10_000 });
};

test.describe('presets de viewport reais', () => {
  test.describe.configure({ timeout: 60_000 });

  test.beforeEach(async ({ page }) => {
    await page.goto('/compare/button');
    await expect(page.locator('.koba-wc-compare')).toBeVisible();
  });

  test('mede browsing contexts reais e redimensiona o mesmo frame', async ({
    page
  }) => {
    await selectViewport(page, 'mobile');
    const region = page.getByRole('region', { name: 'Viewport de validação' });
    const iframe = page.locator('#koba-viewport-frame');
    await expect(region).toBeVisible();
    await expect(region.getByRole('status')).toContainText(
      'Mobile · 390 × 844'
    );
    await expect(iframe).toHaveAttribute('title', /Mobile · 390 × 844/);
    await iframe.evaluate((element) => {
      element.setAttribute('data-preserved-frame', 'true');
    });

    const mobile = await page
      .frameLocator('#koba-viewport-frame')
      .locator('html')
      .evaluate(() => ({
        width: window.innerWidth,
        height: window.innerHeight,
        mobileQuery: matchMedia('(max-width: 767px)').matches,
        nestedFrames: document.querySelectorAll('iframe').length
      }));
    expect(mobile).toEqual({
      width: 390,
      height: 844,
      mobileQuery: true,
      nestedFrames: 0
    });
    await expect(page.locator('#koba-main-content > .koba-compare tgr-button')).toHaveCount(0);

    await selectViewport(page, 'tablet');
    await expect(region.getByRole('status')).toContainText(
      'Tablet · 768 × 1024'
    );
    await expect(iframe).toHaveAttribute('data-preserved-frame', 'true');
    const tablet = await page
      .frameLocator('#koba-viewport-frame')
      .locator('html')
      .evaluate(() => ({
        width: window.innerWidth,
        height: window.innerHeight,
        mobileQuery: matchMedia('(max-width: 767px)').matches
      }));
    expect(tablet).toEqual({
      width: 768,
      height: 1024,
      mobileQuery: false
    });

    await selectViewport(page, 'desktop');
    await expect(region.getByRole('status')).toContainText(
      'Desktop · 1440 × 900'
    );
    expect(
      await page
        .frameLocator('#koba-viewport-frame')
        .locator('html')
        .evaluate(() => [window.innerWidth, window.innerHeight])
    ).toEqual([1440, 900]);
  });

  test('sincroniza locale no mesmo frame e nos três hosts reais', async ({
    page
  }) => {
    await selectViewport(page, 'mobile');
    const iframe = page.locator('#koba-viewport-frame');
    await expect(
      page
        .getByRole('region', { name: 'Viewport de validação' })
        .getByRole('status')
    ).toContainText('aplicado');
    await iframe.evaluate((element) => {
      element.setAttribute('data-locale-frame', 'preserved');
    });

    await selectLocale(page, 'en-US');

    await expect(iframe).toHaveAttribute('data-locale-frame', 'preserved');
    await expect
      .poll(() =>
        page.evaluate(() => {
          const iframe = document.querySelector<HTMLIFrameElement>(
            '#koba-viewport-frame'
          );
          const frameDocument = iframe?.contentDocument;
          const status = document.querySelector<HTMLElement>(
            '[data-viewport-status]'
          );
          return {
            statusApplied: status?.textContent?.includes('aplicado') ?? false,
            shellLang: document.documentElement.lang,
            frameLang: frameDocument?.documentElement.lang,
            frameLocale: frameDocument?.documentElement.dataset.kobaLocale,
            hosts: ['wc', 'react', 'angular'].map((runtime) => {
              const host = frameDocument?.querySelector<HTMLElement>(
                `.koba-compare__pane--${runtime} tgr-button`
              );
              return {
                lang: host?.lang,
                locale: host?.dataset.kobaLocale
              };
            })
          };
        })
      )
      .toEqual({
        statusApplied: true,
        shellLang: 'pt-BR',
        frameLang: 'pt-BR',
        frameLocale: 'en-US',
        hosts: [
          { lang: 'en-US', locale: 'en-US' },
          { lang: 'en-US', locale: 'en-US' },
          { lang: 'en-US', locale: 'en-US' }
        ]
      });
  });

  test('sincroniza props com a URL pai, bloqueia Anemoi e promove navegação', async ({
    page
  }) => {
    await selectViewport(page, 'mobile');
    const frame = page.frameLocator('#koba-viewport-frame');
    await expect(
      page
        .getByRole('region', { name: 'Viewport de validação' })
        .getByRole('status')
    ).toContainText('aplicado');

    await frame.locator('.koba-compare-panel__summary').click();
    await frame.locator('[data-compare-prop="label"]').fill('Viewport sincronizado');
    await selectBrand(page, 'smiles');
    await expect
      .poll(() => new URL(page.url()).searchParams.get('state'))
      .toContain('Viewport sincronizado');
    await expect(frame.locator('[data-compare-prop="label"]')).toHaveValue(
      'Viewport sincronizado'
    );
    await expect(
      frame.getByRole('button', { name: 'Verificar' })
    ).toBeDisabled();
    expect(new URL(page.url()).searchParams.get('kobaFrame')).toBeNull();

    await frame.getByRole('link', { name: /Todos os componentes/ }).click();
    await expect(page).toHaveURL(/\/compare\?/);
    await expect(page.locator('#koba-viewport-frame')).toHaveCount(0);
    await expect(
      page.getByRole('heading', { name: 'Escolha um componente para comparar' })
    ).toBeFocused();
  });

  test('foca o heading interno, contém overflow e preserva semântica no pai', async ({
    page
  }) => {
    await page.setViewportSize({ width: 320, height: 720 });
    await page.reload();
    await selectViewport(page, 'desktop');
    const region = page.getByRole('region', { name: 'Viewport de validação' });
    await expect(region.getByRole('status')).toContainText('aplicado', {
      timeout: 10_000
    });
    const scroller = region.getByRole('group', {
      name: 'Canvas rolável do viewport de validação'
    });
    await region
      .getByRole('button', { name: 'Focar conteúdo do viewport' })
      .focus();
    await page.keyboard.press('Tab');
    await expect(scroller).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await expect
      .poll(() => scroller.evaluate((element) => element.scrollLeft))
      .toBeGreaterThan(0);
    await page.keyboard.press('Tab');
    await expect
      .poll(() =>
        page.evaluate(
          () => document.activeElement?.id === 'koba-viewport-frame'
        )
      )
      .toBe(true);
    await page
      .frameLocator('#koba-viewport-frame')
      .getByRole('link', { name: /Todos os componentes/ })
      .focus();
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const returnedToParent = await page.evaluate(() => {
        const active = document.activeElement;
        return (
          active?.id !== 'koba-viewport-frame' &&
          Boolean(document.getElementById('koba-viewport')?.contains(active))
        );
      });
      if (returnedToParent) {
        break;
      }
      await page.keyboard.press('Shift+Tab');
    }
    await expect
      .poll(() =>
        page.evaluate(() => {
          const active = document.activeElement;
          return (
            active?.id !== 'koba-viewport-frame' &&
            Boolean(document.getElementById('koba-viewport')?.contains(active))
          );
        })
      )
      .toBe(true);
    await region
      .getByRole('button', { name: 'Focar conteúdo do viewport' })
      .click();

    await expect
      .poll(() =>
        page
          .frameLocator('#koba-viewport-frame')
          .locator('body')
          .evaluate(
            () =>
              document.activeElement?.matches('h1, h2') &&
              document.activeElement.textContent?.trim()
          )
      )
      .toContain('Button');

    const overflow = await page.evaluate(() => ({
      documentWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
      mainCount: document.querySelectorAll('main:not([hidden])').length
    }));
    expect(overflow.documentWidth).toBeLessThanOrEqual(overflow.clientWidth);
    expect(overflow.mainCount).toBe(1);
    await expect(scroller).toBeVisible();
    expect(
      await page
        .frameLocator('#koba-viewport-frame')
        .locator('body')
        .evaluate((body) => getComputedStyle(body).overflowX)
    ).toBe('auto');

    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(results.violations).toEqual([]);

    await page.evaluate(() => {
      const url = new URL(window.location.href);
      const environment = JSON.parse(url.searchParams.get('env')!) as Record<
        string,
        unknown
      >;
      url.searchParams.set(
        'env',
        JSON.stringify({ ...environment, viewport: 'fluid' })
      );
      history.pushState({ source: 'viewport-focus-test' }, '', url);
      window.dispatchEvent(
        new PopStateEvent('popstate', { state: history.state })
      );
    });
    await expect(page.locator('#koba-viewport-frame')).toHaveCount(0);
    await expect(
      page.getByRole('link', { name: 'Ambiente e origem' })
    ).toBeFocused();
  });

  test('move o foco do card para o heading interno ao ativar o frame', async ({
    page
  }) => {
    await page.goto('/compare');
    await expect(page.locator('.koba-catalog-card').first()).toBeVisible();
    await selectViewport(page, 'mobile');
    await page.locator('.koba-catalog-card').first().click();
    await expect(
      page
        .getByRole('region', { name: 'Viewport de validação' })
        .getByRole('status')
    ).toContainText('aplicado');

    await expect
      .poll(() =>
        page
          .frameLocator('#koba-viewport-frame')
          .locator('body')
          .evaluate(
            () =>
              document.activeElement?.matches('h1, h2') &&
              document.activeElement.textContent?.trim()
          )
      )
      .toBeTruthy();
  });

  test('migra env v1 para fluid e remove parâmetros técnicos no topo', async ({
    page
  }) => {
    const legacy = encodeURIComponent(
      JSON.stringify({
        version: 1,
        brand: 'smiles',
        theme: 'dark',
        grid: false,
        runtimes: ['wc', 'react', 'angular']
      })
    );
    await page.goto(
      `/compare/button?env=${legacy}&kobaFrame=1&kobaSession=stale`
    );

    await expect(page.locator('html')).toHaveAttribute(
      'data-koba-viewport',
      'fluid'
    );
    await expect(page.locator('.koba-header')).toBeVisible();
    expect(new URL(page.url()).searchParams.get('kobaFrame')).toBeNull();
    expect(new URL(page.url()).searchParams.get('kobaSession')).toBeNull();
  });

  test('reload e histórico pertencem ao pai sem passos internos extras', async ({
    page
  }) => {
    await selectViewport(page, 'mobile');
    let frame = page.frameLocator('#koba-viewport-frame');
    await expect(
      page
        .getByRole('region', { name: 'Viewport de validação' })
        .getByRole('status')
    ).toContainText('aplicado');
    await frame.locator('.koba-compare-panel__summary').click();
    await frame.locator('[data-compare-prop="label"]').fill('Persistido no reload');
    await expect
      .poll(() => new URL(page.url()).searchParams.get('state'))
      .toContain('Persistido no reload');

    await page.reload();
    frame = page.frameLocator('#koba-viewport-frame');
    await expect(
      page
        .getByRole('region', { name: 'Viewport de validação' })
        .getByRole('status')
    ).toContainText('Mobile · 390 × 844');
    await frame.locator('.koba-compare-panel__summary').click();
    await expect(frame.locator('[data-compare-prop="label"]')).toHaveValue(
      'Persistido no reload'
    );

    await frame.getByRole('link', { name: /Todos os componentes/ }).click();
    await expect(page).toHaveURL(/\/compare\?/);
    const cards = page.locator('.koba-catalog-card');
    await expect(cards.first()).toBeVisible();
    expect(await cards.count()).toBeGreaterThan(1);
    const secondPath = new URL(
      (await cards.nth(1).getAttribute('href'))!,
      page.url()
    ).pathname;
    await cards.nth(1).click();
    await expect(page).toHaveURL(new RegExp(`${secondPath.replace('/', '\\/')}`));
    await expect(
      page
        .getByRole('region', { name: 'Viewport de validação' })
        .getByRole('status')
    ).toContainText('Mobile · 390 × 844');

    await page.goBack();
    await expect(page).toHaveURL(/\/compare\?/);
    await expect(page.locator('#koba-viewport-frame')).toHaveCount(0);
    await page.goBack();
    await expect(page).toHaveURL(/\/compare\/button\?/);
    expect(new URL(page.url()).searchParams.get('kobaFrame')).toBeNull();
    await expect(
      page
        .getByRole('region', { name: 'Viewport de validação' })
        .getByRole('status')
    ).toContainText('Mobile · 390 × 844');

    await page.goForward();
    await expect(page).toHaveURL(/\/compare\?/);
    await page.goForward();
    await expect(page).toHaveURL(
      new RegExp(`${secondPath.replace('/', '\\/')}\\?`)
    );
  });
});
