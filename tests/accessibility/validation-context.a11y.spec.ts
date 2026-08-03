import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page, type Route } from '@playwright/test';

const SCENARIO = '/scenarios/card-action-smoke?runtime=wc';
const SOURCE_FINGERPRINT =
  'sha256:abcdefabcdefabcdefabcdefabcdefabcdefabcdefabcdefabcdefabcdefabcd';

const formatViolations = (
  violations: Awaited<ReturnType<AxeBuilder['analyze']>>['violations']
): string =>
  violations
    .map(
      ({ help, id, nodes }) =>
        `${id}: ${help}\n${nodes.map(({ target }) => `  - ${target.join(' ')}`).join('\n')}`
    )
    .join('\n');

const sourceSnapshot = ({
  mode = 'dev',
  buildFresh = true,
  fingerprint = SOURCE_FINGERPRINT,
  failure
}: {
  mode?: 'dev' | 'build-readonly';
  buildFresh?: boolean;
  fingerprint?: string;
  failure?: Record<string, unknown>;
} = {}) => ({
  schemaVersion: 1,
  mode,
  revision: 9,
  phase: failure ? 'failed' : 'ready',
  active: {
    kind: mode === 'dev' ? 'local' : 'published',
    id: mode === 'dev' ? 'local' : 'release-candidate',
    label:
      mode === 'dev'
        ? 'Checkout local de validação com um nome intencionalmente muito longo para reflow'
        : 'Release candidate homologável',
    branch: mode === 'dev' ? 'feat/context' : undefined,
    dirty: mode === 'dev',
    buildFresh,
    fingerprint: fingerprint || undefined,
    packages: [
      {
        name: '@gol-smiles/tangerina-web-core',
        version: '1.2.3',
        source: mode === 'dev' ? 'local' : 'registry',
        integrity: 'sha512-package-integrity'
      }
    ]
  },
  candidates:
    mode === 'dev'
      ? [
          {
            kind: 'local',
            id: 'local',
            label: 'Checkout local',
            availability: 'selectable',
            diagnostics: []
          },
          {
            kind: 'published',
            id: 'release-candidate',
            label: 'Release candidate',
            availability: 'selectable',
            diagnostics: []
          }
        ]
      : [],
  ...(failure ? { lastFailure: failure } : {})
});

const routeSource = async (
  page: Page,
  snapshot: ReturnType<typeof sourceSnapshot>
): Promise<void> => {
  await page.route('http://127.0.0.1:8999/api/ds-source', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: {
        'Access-Control-Allow-Origin': 'http://localhost:9000'
      },
      body: JSON.stringify(snapshot)
    });
  });
};

test.describe('portal de contexto da validação', () => {
  test('descarta o owner no pagehide mesmo com manifesto ainda pendente', async ({
    page
  }) => {
    let pendingManifest: Route | undefined;
    await page.route('**/koba-manifest.json', async (route) => {
      pendingManifest = route;
    });
    await page.goto(SCENARIO, { waitUntil: 'domcontentloaded' });
    const context = page.getByRole('region', {
      name: 'Contexto de validação'
    });
    await expect(context).toHaveAttribute('aria-busy', 'true');

    await page.evaluate(() => {
      window.dispatchEvent(
        new PageTransitionEvent('pagehide', { persisted: false })
      );
    });

    await expect(context).toHaveCount(0);
    await pendingManifest?.abort();
  });

  test('preserva o owner flex do conteúdo e o rodapé em páginas curtas', async ({
    page
  }) => {
    await routeSource(page, sourceSnapshot());
    await page.setViewportSize({ width: 1440, height: 1200 });
    await page.goto(SCENARIO);
    await expect(page.locator('#koba-scenario-status')).toContainText(
      'Pronto para validar'
    );

    const layout = await page.evaluate(() => {
      const routerSlot = document.getElementById('koba-router-slot')!;
      const main = document.getElementById('koba-main-content')!;
      const footer = document.querySelector<HTMLElement>('.koba-footer')!;
      const routerStyle = getComputedStyle(routerSlot);
      const mainStyle = getComputedStyle(main);
      return {
        routerDisplay: routerStyle.display,
        routerDirection: routerStyle.flexDirection,
        routerGrow: routerStyle.flexGrow,
        mainGrow: mainStyle.flexGrow,
        footerBottom: footer.getBoundingClientRect().bottom,
        viewportHeight: window.innerHeight
      };
    });

    expect(layout).toMatchObject({
      routerDisplay: 'flex',
      routerDirection: 'column',
      routerGrow: '1',
      mainGrow: '1'
    });
    expect(layout.footerBottom).toBeGreaterThanOrEqual(layout.viewportHeight);
  });

  test('mantém faixa <=96px, main <=160px e sem overflow nos seams normativos', async ({
    page
  }) => {
    await routeSource(page, sourceSnapshot());
    for (const width of [320, 390, 391, 412, 430, 480, 481, 768, 1023, 1024, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(SCENARIO);
      await expect(page.locator('#koba-scenario-status')).toContainText(
        'Pronto para validar'
      );
      const context = page.getByRole('region', {
        name: 'Contexto de validação'
      });
      await expect(context).toBeVisible();
      expect(
        await context.evaluate(
          (node, main) =>
            Boolean(
              node.compareDocumentPosition(document.querySelector(main)!) &
                Node.DOCUMENT_POSITION_FOLLOWING
            ),
          '#koba-main-content'
        )
      ).toBe(true);
      await expect(context.getByRole('group', { name: 'Ambiente' })).toBeVisible();
      await expect(
        context.getByRole('group', { name: 'Origem do Design System' })
      ).toBeVisible();

      const geometry = await page.evaluate(() => {
        const core = document.querySelector('.koba-context__core')!;
        const main = document.getElementById('koba-main-content')!;
        const opener = document.querySelector<HTMLElement>('[data-context-open]')!;
        return {
          coreHeight: core.getBoundingClientRect().height,
          mainTop: main.getBoundingClientRect().top,
          openerHeight: opener.getBoundingClientRect().height,
          documentFits:
            document.documentElement.scrollWidth <=
            document.documentElement.clientWidth
        };
      });
      expect(geometry.coreHeight).toBeLessThanOrEqual(96);
      expect(geometry.mainTop).toBeLessThanOrEqual(160);
      expect(geometry.openerHeight).toBeGreaterThanOrEqual(48);
      expect(geometry.documentFits).toBe(true);
      if (width <= 480) {
        const accessibleSource = await context
          .getByRole('group', { name: 'Origem do Design System' })
          .evaluate((node) => node.textContent);
        expect(accessibleSource).toContain(sourceSnapshot().active.fingerprint);
        await expect(
          context.locator('[data-context-source-state]')
        ).toContainText('Alterações locais');
        const sourceFit = await context.evaluate((root) => {
          const line = root.querySelector<HTMLElement>(
            '.koba-context__source-line'
          )!;
          const name = root.querySelector<HTMLElement>(
            '[data-context-visible-source]'
          )!;
          const state = root.querySelector<HTMLElement>(
            '[data-context-source-state]'
          )!;
          return {
            nameWidth: name.getBoundingClientRect().width,
            stateFits: state.scrollWidth <= state.clientWidth,
            hasOrphanDelimiter: /·\s*·/.test(line.innerText)
          };
        });
        expect(sourceFit.nameWidth).toBeGreaterThanOrEqual(32);
        expect(sourceFit.stateFits).toBe(true);
        expect(sourceFit.hasOrphanDelimiter).toBe(false);
      }
    }
  });

  test('usa dialog modal, foco no h2, live nodes estáveis, Escape e reduced motion', async ({
    page
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await routeSource(page, sourceSnapshot());
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(SCENARIO);
    const context = page.getByRole('region', {
      name: 'Contexto de validação'
    });
    const opener = context.getByRole('button', {
      name: 'Configurar contexto'
    });
    const identitiesBefore = await context.evaluate((root) => {
      const nodes = Array.from(root.querySelectorAll('[role="status"],[role="alert"]'));
      nodes.forEach((node, index) =>
        node.setAttribute('data-live-identity', String(index))
      );
      return nodes.length;
    });
    expect(identitiesBefore).toBe(4);

    await opener.focus();
    await page.keyboard.press('Enter');
    const dialog = page.getByRole('dialog', { name: 'Configurar contexto' });
    const heading = dialog.getByRole('heading', {
      level: 2,
      name: 'Configurar contexto'
    });
    await expect(heading).toBeFocused();
    expect(await dialog.evaluate((node) => node.matches(':modal'))).toBe(true);

    const openResults = await new AxeBuilder({ page })
      .include('.koba-context-dialog')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(
      openResults.violations,
      formatViolations(openResults.violations)
    ).toEqual([]);

    for (let index = 0; index < 10; index += 1) {
      await page.keyboard.press('Tab');
      expect(
        await dialog.evaluate((node) => node.contains(document.activeElement))
      ).toBe(true);
    }
    await page.keyboard.press('Shift+Tab');
    expect(
      await dialog.evaluate((node) => node.contains(document.activeElement))
    ).toBe(true);
    await page.locator('#koba-main-content .koba-scenario-screen__title').focus();
    expect(
      await dialog.evaluate((node) => node.contains(document.activeElement))
    ).toBe(true);

    const brand = dialog.getByRole('combobox', { name: 'Marca' });
    await brand.focus();
    await brand.selectOption('smiles');
    await expect(brand).toBeFocused();
    await expect(dialog.getByRole('status')).toContainText('Smiles');
    await expect(dialog).toBeVisible();
    expect(
      await context
        .locator('[data-live-identity]')
        .evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-live-identity')))
    ).toEqual(['0', '1', '2', '3']);

    const motion = await dialog.evaluate((node) => {
      const style = getComputedStyle(node);
      return [style.animationName, style.animationDuration, style.transitionDuration];
    });
    expect(motion).toEqual(['none', '0s', '0s']);

    await dialog.getByRole('button', { name: 'Fechar configurações' }).click();
    await expect(dialog).not.toBeVisible();
    await expect(opener).toBeFocused();
    await expect(context.getByRole('status')).toHaveText('');

    await opener.click();
    await page.keyboard.press('Escape');
    await expect(dialog).not.toBeVisible();
    await expect(opener).toBeFocused();

    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(results.violations, formatViolations(results.violations)).toEqual([]);
  });

  test('mantém origem read-only em QA e expõe fingerprint completo sem hover', async ({
    page
  }) => {
    const snapshot = sourceSnapshot({ mode: 'build-readonly' });
    await routeSource(page, snapshot);
    await page.goto(SCENARIO);
    const context = page.getByRole('region', {
      name: 'Contexto de validação'
    });
    await context
      .getByRole('button', { name: 'Configurar contexto' })
      .click();
    const dialog = page.getByRole('dialog', { name: 'Configurar contexto' });

    await expect(dialog.getByRole('combobox', { name: 'Usar origem' })).toHaveCount(0);
    await expect(
      dialog.getByRole('button', { name: 'Aplicar origem e recarregar Koba' })
    ).toHaveCount(0);
    const fingerprint = dialog.locator('[data-context-full-fingerprint]');
    await expect(fingerprint).toHaveText(snapshot.active.fingerprint);
    expect(await fingerprint.evaluate((node) => getComputedStyle(node).userSelect)).toBe(
      'text'
    );
    await expect(dialog.locator('[data-context-packages-list]')).toContainText(
      'sha512-package-integrity'
    );

    await page.unroute('http://127.0.0.1:8999/api/ds-source');
    await routeSource(
      page,
      sourceSnapshot({ mode: 'build-readonly', fingerprint: '' })
    );
    await page.reload();
    await page
      .getByRole('region', { name: 'Contexto de validação' })
      .getByRole('button', { name: 'Configurar contexto' })
      .click();
    await expect(
      page
        .getByRole('dialog', { name: 'Configurar contexto' })
        .locator('[data-context-full-fingerprint]')
    ).toHaveText('Fingerprint indisponível');
  });

  test('promove stale e falha acionável fora do dialog sem live role', async ({
    page
  }) => {
    await routeSource(page, sourceSnapshot({ buildFresh: false }));
    await page.goto(SCENARIO);
    let context = page.getByRole('region', {
      name: 'Contexto de validação'
    });
    let notice = context.locator('[data-context-source-notice]');
    await expect(notice).toContainText('Build local defasado.');
    await expect(notice).not.toHaveAttribute('role');
    await expect(context.getByRole('button', { name: 'Tentar novamente' })).toHaveCount(0);

    await page.unroute('http://127.0.0.1:8999/api/ds-source');
    await routeSource(
      page,
      sourceSnapshot({
        failure: {
          code: 'VALIDATION_FAILED',
          stage: 'validate',
          message: 'O profile não passou na validação.',
          previousSourcePreserved: true,
          retryable: true,
          candidateId: 'release-candidate',
          diagnostics: ['docs.json ausente']
        }
      })
    );
    await page.reload();
    context = page.getByRole('region', { name: 'Contexto de validação' });
    notice = context.locator('[data-context-source-notice]');
    await expect(notice).toContainText('O profile não passou na validação.');
    await expect(notice).toContainText('docs.json ausente');
    const retry = context.getByRole('button', { name: 'Tentar novamente' });
    await expect(retry).toBeVisible();
    await expect(retry).toHaveAttribute(
      'aria-describedby',
      /koba-context-source-recovery/
    );
    await expect(context.getByRole('button')).toHaveText([
      'Configurar contexto',
      'Tentar novamente'
    ]);
    const title = page.getByRole('heading', { level: 1, name: 'Ação em card' });
    await title.focus();
    await page.keyboard.press('Tab');
    await expect(
      page.getByRole('combobox', { name: 'Runtime em execução' })
    ).toBeFocused();
  });

  test('mantém contexto global somente no parent do viewport fixo', async ({ page }) => {
    const target = new URL(SCENARIO, 'http://localhost');
    target.searchParams.set(
      'env',
      JSON.stringify({
        version: 3,
        brand: 'gol',
        theme: 'light',
        locale: 'pt-BR',
        viewport: 'mobile',
        grid: false,
        runtimes: ['wc', 'react', 'angular']
      })
    );
    await page.goto(`${target.pathname}${target.search}`);
    await expect(
      page.getByRole('region', { name: 'Contexto de validação' })
    ).toHaveCount(1);
    await expect(
      page.frameLocator('#koba-viewport-frame').locator('#koba-validation-context')
    ).toHaveCount(0);
  });
});
