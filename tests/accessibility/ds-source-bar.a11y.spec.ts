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
  buildFresh = true,
  lastFailure
}: {
  mode?: 'dev' | 'build-readonly';
  phase?: 'ready' | 'failed';
  buildFresh?: boolean;
  lastFailure?: Record<string, unknown>;
} = {}) => ({
  schemaVersion: 1,
  mode,
  revision: 7,
  phase,
  active: {
    kind: mode === 'dev' ? 'local' : 'published',
    id: mode === 'dev' ? 'local' : 'release-candidate',
    label: mode === 'dev' ? 'Checkout local' : 'Release candidate',
    branch: mode === 'dev' ? 'feat/ds-source' : undefined,
    commit: '0123456789abcdef',
    dirty: false,
    buildFresh,
    fingerprint:
      'sha256:abcdefabcdefabcdefabcdefabcdefabcdefabcdefabcdefabcdefabcdefabcd',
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

const summary = (page: Page) =>
  page.getByRole('region', {
    name: 'Origem ativa e acesso ao ambiente'
  });

const openSource = async (page: Page): Promise<void> => {
  await summary(page).getByRole('link', { name: 'Ambiente e origem' }).click();
  await expect(page).toHaveURL(/\/context$/);
  await expect(
    page.getByRole('heading', { level: 2, name: 'Origem do Design System' })
  ).toBeVisible();
};

test.describe('origem do Design System', () => {
  test('resume a origem na validação e concentra os detalhes em /context', async ({
    page
  }) => {
    await routeSnapshot(page, routedSnapshot());
    await page.goto('/inventory');

    await expect(summary(page)).toContainText('Origem ativa:');
    await expect(summary(page)).toContainText('Checkout local');
    await expect(summary(page)).not.toContainText('feat/ds-source');
    await expect(summary(page)).not.toContainText('sha256:');

    await openSource(page);
    const source = page.getByRole('region', { name: 'Origem do Design System' });
    await expect(source).toContainText('feat/ds-source');
    await expect(source).toContainText('0123456789abcdef');
    await expect(source).toContainText('sha256:abcdef');
    await source.getByText(/Proveniência e pacotes/).click();
    await expect(source).toContainText('@gol-smiles/tangerina-web-core');
    await expect(source).toContainText('sha512-package-integrity');
  });

  test('mantém a seleção pendente até a confirmação explícita', async ({ page }) => {
    await routeSnapshot(page, routedSnapshot());
    await page.goto('/inventory');
    await openSource(page);
    const source = page.getByRole('region', { name: 'Origem do Design System' });
    const select = source.getByRole('combobox', { name: 'Usar origem' });
    const apply = source.getByRole('button', {
      name: 'Aplicar origem e recarregar Koba'
    });

    await select.selectOption('release-candidate');

    await expect(source).toContainText(
      'A origem ativa continua Checkout local até você aplicar a seleção.'
    );
    await expect(apply).toBeEnabled();
    await expect(page).toHaveURL('http://localhost:9000/context');
  });

  test('mantém alvos de 48px, foco visível e conformidade axe', async ({ page }) => {
    await routeSnapshot(page, routedSnapshot());
    await page.goto('/inventory');
    await openSource(page);
    const source = page.getByRole('region', { name: 'Origem do Design System' });
    const controls = [
      source.getByRole('combobox', { name: 'Usar origem' }),
      source.getByRole('button', { name: 'Aplicar origem e recarregar Koba' }),
      source.getByText(/Proveniência e pacotes/)
    ];

    for (const control of controls) {
      expect((await control.boundingBox())?.height).toBeGreaterThanOrEqual(48);
    }
    await controls[0].focus();
    await expect(controls[0]).toBeFocused();
    expect(
      await controls[0].evaluate((element) => getComputedStyle(element).outlineStyle)
    ).not.toBe('none');

    const results = await new AxeBuilder({ page })
      .include('.koba-context-page__section--source')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(results.violations, formatViolations(results.violations)).toEqual([]);
  });

  test('reflui em 320px sem overflow horizontal', async ({ page }) => {
    await routeSnapshot(page, routedSnapshot());
    await page.setViewportSize({ width: 320, height: 720 });
    await page.goto('/inventory');
    await openSource(page);

    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= document.documentElement.clientWidth
      )
    ).toBe(true);
    const controls = await page
      .locator(
        '.koba-context-page__section--source select, .koba-context-page__section--source button:not([hidden]), .koba-context-page__section--source summary'
      )
      .evaluateAll((nodes) =>
        nodes.map((node) => ({
          width: node.getBoundingClientRect().width,
          height: node.getBoundingClientRect().height
        }))
      );
    controls.forEach(({ width, height }) => {
      expect(width).toBeLessThanOrEqual(296);
      expect(height).toBeGreaterThanOrEqual(48);
    });
  });

  test('mantém o alerta breve fora da tela e explica build defasado dentro dela', async ({
    page
  }) => {
    await routeSnapshot(page, routedSnapshot({ buildFresh: false }));
    await page.goto('/inventory');

    await expect(summary(page)).toContainText('Build local defasado.');
    await expect(summary(page)).not.toContainText('Recompile o checkout local');
    await summary(page).getByRole('link', { name: 'Revisar origem' }).click();
    await expect(page.getByText('Recompile o checkout local antes de validar.')).toBeVisible();
  });

  test('expõe falha, diagnóstico e retry apenas na tela organizada', async ({ page }) => {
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
    await page.goto('/inventory');

    await expect(summary(page)).toContainText('atenção necessária');
    await expect(summary(page)).not.toContainText('docs.json ausente');
    await openSource(page);
    const source = page.getByRole('region', { name: 'Origem do Design System' });
    await expect(source).toContainText('A origem anterior continua ativa');
    await expect(source).toContainText('docs.json ausente');
    await expect(
      source.getByRole('button', { name: 'Tentar novamente' })
    ).toBeVisible();
  });

  test('mantém a origem somente leitura no build entregue ao QA', async ({ page }) => {
    await routeSnapshot(page, routedSnapshot({ mode: 'build-readonly' }));
    await page.goto('/inventory');
    await openSource(page);
    const source = page.getByRole('region', { name: 'Origem do Design System' });

    await expect(source.getByRole('combobox', { name: 'Usar origem' })).toHaveCount(0);
    await expect(
      source.getByRole('button', { name: 'Aplicar origem e recarregar Koba' })
    ).toHaveCount(0);
    await expect(source).toContainText('Release candidate');
    await expect(source).toContainText('sha256:abcdef');
  });
});
