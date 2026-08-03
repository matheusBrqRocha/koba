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

const routedSnapshot = ({
  mode = 'dev',
  phase = 'ready',
  lastFailure
}: {
  mode?: 'dev' | 'build-readonly';
  phase?: 'ready' | 'failed';
  lastFailure?: Record<string, unknown>;
} = {}) => ({
  schemaVersion: 1,
  mode,
  revision: 7,
  phase,
  active: {
    kind: 'local',
    id: 'local',
    label: 'Checkout local',
    branch: 'feat/ds-source',
    commit: '0123456789abcdef',
    dirty: false,
    buildFresh: true,
    packages: [
      {
        name: '@gol-smiles/tangerina-web-core',
        version: '1.2.3',
        source: 'local'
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
  ...(lastFailure ? { lastFailure } : {})
});

const routeSnapshot = async (
  page: Page,
  snapshot: ReturnType<typeof routedSnapshot>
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

test.describe('barra de origem do Design System', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/inventory');
    await expect(
      page.getByRole('complementary', { name: 'Origem do Design System' })
    ).toBeVisible();
  });

  test('aparece após o cabeçalho, expõe a origem e detalha os cinco pacotes', async ({
    page
  }) => {
    const bar = page.getByRole('complementary', {
      name: 'Origem do Design System'
    });

    expect(
      await page.locator('.koba-header').evaluate(
        (header) => ({
          slot: header.nextElementSibling?.id,
          bar: header.nextElementSibling?.firstElementChild?.id
        })
      )
    ).toEqual({
      slot: 'koba-ds-source-slot',
      bar: 'koba-ds-source'
    });
    await expect(bar.locator('.koba-ds-source__badge')).toHaveText('Local');
    await bar.getByRole('button', { name: 'Ver detalhes' }).click();
    await expect(bar.getByRole('heading', { name: 'Pacotes da origem ativa' })).toBeVisible();
    await expect(bar.locator('.koba-ds-source__package')).toHaveCount(5);
    await expect(bar).toContainText('Componentes');
    await expect(bar).toContainText('WC 4/4 · React 4/4 · Angular 4/4');
  });

  test('mantém seleção pendente até a confirmação explícita', async ({ page }) => {
    const bar = page.getByRole('complementary', {
      name: 'Origem do Design System'
    });
    const originalUrl = page.url();
    const select = bar.getByRole('combobox', { name: 'Usar origem' });
    const apply = bar.getByRole('button', {
      name: 'Aplicar origem e recarregar Koba'
    });

    await select.selectOption('example-alpha-registry');

    await expect(
      bar.getByText(
        'Alteração pendente. A origem ativa continua Checkout local.'
      )
    ).toBeVisible();
    await expect(apply).toBeEnabled();
    expect(page.url()).toBe(originalUrl);
  });

  test('mantém controles com 48px, foco visível e sem violações axe', async ({
    page
  }) => {
    const bar = page.getByRole('complementary', {
      name: 'Origem do Design System'
    });
    const controls = [
      bar.getByRole('combobox', { name: 'Usar origem' }),
      bar.getByRole('button', { name: 'Aplicar origem e recarregar Koba' }),
      bar.getByRole('button', { name: 'Ver detalhes' })
    ];

    for (const control of controls) {
      const box = await control.boundingBox();
      expect(box?.height).toBeGreaterThanOrEqual(48);
    }

    await controls[0].focus();
    await expect(controls[0]).toBeFocused();
    expect(
      await controls[0].evaluate((element) => getComputedStyle(element).outlineStyle)
    ).not.toBe('none');

    const results = await new AxeBuilder({ page })
      .include('#koba-ds-source')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();

    expect(results.violations, formatViolations(results.violations)).toEqual([]);
  });

  test('empilha a barra em 390px sem overflow horizontal', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.reload();
    await expect(
      page.getByRole('complementary', { name: 'Origem do Design System' })
    ).toBeVisible();

    const dimensions = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth
    }));
    expect(dimensions.scrollWidth).toBeLessThanOrEqual(dimensions.clientWidth);

    const widths = await page
      .locator(
        '#koba-ds-source select, #koba-ds-source button:not([hidden])'
      )
      .evaluateAll((controls) =>
        controls.map((control) => control.getBoundingClientRect().width)
      );
    widths.forEach((width) => expect(width).toBeLessThanOrEqual(342));
  });

  test('reserva a geometria mobile enquanto identifica a origem', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route('http://127.0.0.1:8999/api/ds-source', async (route) => {
      await gate;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        headers: { 'Access-Control-Allow-Origin': 'http://localhost:9000' },
        body: JSON.stringify(routedSnapshot())
      });
    });

    await page.reload({ waitUntil: 'domcontentloaded' });
    const bar = page.getByRole('complementary', {
      name: 'Origem do Design System'
    });
    await expect(bar.getByRole('status')).toHaveText(
      'Identificando origem do Design System…'
    );
    const loadingHeight = await bar.evaluate(
      (element) => element.getBoundingClientRect().height
    );
    await expect(bar.locator('.koba-ds-source__controls')).toHaveAttribute(
      'aria-hidden',
      'true'
    );

    release();
    await expect(bar.getByRole('combobox', { name: 'Usar origem' })).toBeVisible();
    const readyHeight = await bar.evaluate(
      (element) => element.getBoundingClientRect().height
    );

    expect(Math.abs(readyHeight - loadingHeight)).toBeLessThanOrEqual(24);
  });

  test('distingue stale de falha e preserva o grid do notice no desktop e mobile', async ({
    page
  }) => {
    const staleSnapshot = routedSnapshot();
    staleSnapshot.active.buildFresh = false;
    await routeSnapshot(page, staleSnapshot);
    await page.reload();

    const bar = page.getByRole('complementary', {
      name: 'Origem do Design System'
    });
    const notice = bar.locator("[data-source-notice='stale']");
    await expect(notice).toContainText('Build local defasado.');
    await expect(notice.locator('.koba-ds-source__notice-icon')).toHaveText('⚠');
    expect(
      await notice.evaluate((element) => {
        const style = getComputedStyle(element);
        const copy = getComputedStyle(
          element.querySelector<HTMLElement>('.koba-ds-source__notice-copy')!
        );
        const actions = getComputedStyle(
          element.querySelector<HTMLElement>('.koba-ds-source__alert-actions')!
        );
        return {
          backgroundColor: style.backgroundColor,
          borderColor: style.borderTopColor,
          copyColumn: copy.gridColumnStart,
          actionsColumn: actions.gridColumnStart
        };
      })
    ).toEqual({
      backgroundColor: 'rgb(255, 248, 234)',
      borderColor: 'rgb(201, 130, 18)',
      copyColumn: '1',
      actionsColumn: '2'
    });

    await page.setViewportSize({ width: 390, height: 844 });
    await expect(notice).toBeVisible();
    expect(
      await notice.locator('.koba-ds-source__alert-actions').evaluate(
        (element) => getComputedStyle(element).gridColumnStart
      )
    ).toBe('1');
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= document.documentElement.clientWidth
      )
    ).toBe(true);
  });

  test('preserva distinção de controles e foco em cores forçadas', async ({
    page
  }) => {
    await page.emulateMedia({ forcedColors: 'active' });
    const details = page
      .getByRole('complementary', { name: 'Origem do Design System' })
      .getByRole('button', { name: 'Ver detalhes' });

    await details.focus();

    await expect(details).toBeFocused();
    expect(
      await details.evaluate((element) => getComputedStyle(element).outlineStyle)
    ).not.toBe('none');
    expect(
      await details.evaluate((element) => getComputedStyle(element).borderStyle)
    ).not.toBe('none');
  });

  test('expõe falha, diagnóstico e retry sem violações axe', async ({ page }) => {
    await routeSnapshot(
      page,
      routedSnapshot({
        phase: 'failed',
        lastFailure: {
          code: 'VALIDATION_FAILED',
          stage: 'validate',
          message: 'O manifesto não atende ao contrato.',
          previousSourcePreserved: true,
          retryable: true,
          candidateId: 'release-candidate',
          diagnostics: [
            {
              packageName: '@gol-smiles/tangerina-web-core',
              message: 'docs.json ausente'
            }
          ]
        }
      })
    );
    await page.reload();

    const bar = page.getByRole('complementary', {
      name: 'Origem do Design System'
    });
    const alert = bar.locator('[data-source-failure]');
    await expect(alert).toContainText('A origem anterior continua ativa');
    await expect(bar.getByRole('alert')).toHaveText('');
    await expect(
      alert.getByRole('button', { name: 'Tentar novamente' })
    ).toBeVisible();
    await alert.getByRole('button', { name: 'Ver diagnóstico' }).click();
    await expect(alert).toContainText('Código VALIDATION_FAILED');
    await expect(alert).toContainText('docs.json ausente');

    const results = await new AxeBuilder({ page })
      .include('#koba-ds-source')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(results.violations, formatViolations(results.violations)).toEqual([]);
  });

  test('mantém a interface somente leitura quando o snapshot é de build', async ({
    page
  }) => {
    await routeSnapshot(
      page,
      routedSnapshot({ mode: 'build-readonly' })
    );
    await page.reload();

    const bar = page.getByRole('complementary', {
      name: 'Origem do Design System'
    });
    await expect(bar.getByRole('combobox')).toHaveCount(0);
    await expect(
      bar.getByRole('button', { name: 'Aplicar origem e recarregar Koba' })
    ).toHaveCount(0);
    await expect(bar.getByRole('button', { name: 'Ver detalhes' })).toBeVisible();

    const results = await new AxeBuilder({ page })
      .include('#koba-ds-source')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(results.violations, formatViolations(results.violations)).toEqual([]);
  });

  test('restaura o foco no status após reload confirmado', async ({ page }) => {
    await page.evaluate(() => {
      window.sessionStorage.setItem(
        'koba:ds-source:return',
        JSON.stringify({
          url: '/inventory',
          message: 'Release candidate está ativa.'
        })
      );
    });
    await page.reload();

    const status = page
      .getByRole('complementary', { name: 'Origem do Design System' })
      .getByRole('status');
    await expect(status).toHaveText('Release candidate está ativa.');
    await expect(status).toBeFocused();
  });
});
