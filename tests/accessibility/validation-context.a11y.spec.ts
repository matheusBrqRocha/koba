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
    commit: mode === 'dev' ? 'a1b2c3d4' : 'release-2026-08',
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

const summary = (page: Page) =>
  page.getByRole('region', {
    name: 'Origem ativa e acesso ao ambiente'
  });

const openContext = async (page: Page): Promise<void> => {
  await summary(page).getByRole('link', { name: 'Ambiente e origem' }).click();
  await expect(page).toHaveURL(/\/context$/);
  await expect(
    page.getByRole('heading', {
      level: 1,
      name: 'Configurações de validação'
    })
  ).toBeFocused();
};

test.describe('tela de ambiente e origem', () => {
  test('mantém somente a tela de contexto visível no acesso direto', async ({
    page
  }) => {
    await routeSource(page, sourceSnapshot());
    await page.goto('/context');

    await expect(page.locator('#koba-context-main')).toBeVisible();
    await expect(page.locator('#koba-router-slot')).toBeHidden();
    await expect(page.locator('#koba-router-slot')).toHaveAttribute('inert', '');
    await expect(summary(page)).toBeHidden();
    await expect(
      page.getByRole('heading', {
        level: 1,
        name: 'Configurações de validação'
      })
    ).toBeFocused();
    const headingDecoration = await page
      .getByRole('heading', {
        level: 1,
        name: 'Configurações de validação'
      })
      .evaluate((node) => getComputedStyle(node).textDecorationLine);
    expect(headingDecoration).toContain('underline');

    const skipLink = page.getByRole('link', { name: 'Pular para o conteúdo' });
    await skipLink.focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('#koba-context-main')).toBeFocused();
  });

  test('descarta o owner no pagehide mesmo com manifesto ainda pendente', async ({
    page
  }) => {
    let pendingManifest: Route | undefined;
    await page.route('**/koba-manifest.json', async (route) => {
      pendingManifest = route;
    });
    await page.goto(SCENARIO, { waitUntil: 'domcontentloaded' });
    await expect(summary(page)).toHaveAttribute('aria-busy', 'true');

    await page.evaluate(() => {
      window.dispatchEvent(
        new PageTransitionEvent('pagehide', { persisted: false })
      );
    });

    await expect(summary(page)).toHaveCount(0);
    await pendingManifest?.abort();
  });

  test('mantém um resumo breve, explícito e sem overflow nos seams normativos', async ({
    page
  }) => {
    await routeSource(page, sourceSnapshot());
    for (const width of [320, 390, 480, 768, 1024, 1100, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(SCENARIO);
      await expect(page.locator('#koba-scenario-status')).toContainText(
        'Pronto para validar'
      );
      await expect(summary(page)).toBeVisible();
      await expect(summary(page)).toContainText('Origem ativa:');
      await expect(summary(page)).toContainText('alterações locais');
      await expect(summary(page)).not.toContainText('pt-BR');
      await expect(summary(page)).not.toContainText(SOURCE_FINGERPRINT);

      const geometry = await page.evaluate(() => {
        const context = document.querySelector<HTMLElement>(
          '.koba-context-summary'
        )!;
        const main = document.getElementById('koba-main-content')!;
        const opener = document.querySelector<HTMLElement>(
          '[data-koba-context-open]'
        )!;
        return {
          contextHeight: context.getBoundingClientRect().height,
          mainTop: main.getBoundingClientRect().top,
          openerWidth: opener.getBoundingClientRect().width,
          openerHeight: opener.getBoundingClientRect().height,
          documentFits:
            document.documentElement.scrollWidth <=
            document.documentElement.clientWidth
        };
      });
      expect(geometry.contextHeight).toBeLessThanOrEqual(96);
      expect(geometry.mainTop).toBeLessThanOrEqual(160);
      expect(geometry.openerWidth).toBeGreaterThanOrEqual(48);
      expect(geometry.openerHeight).toBeGreaterThanOrEqual(48);
      expect(geometry.documentFits).toBe(true);
    }
  });

  test('abre /context, preserva o cenário e restaura DOM, foco e URL', async ({
    page
  }) => {
    await routeSource(page, sourceSnapshot());
    await page.setViewportSize({ width: 1200, height: 500 });

    for (const runtime of ['wc', 'react', 'angular'] as const) {
      await page.goto(`/scenarios/card-action-smoke?runtime=${runtime}`);
      await expect(page.locator('#koba-scenario-status')).toContainText(
        'Pronto para validar'
      );
      const host = page.locator('[data-koba-scenario-node="continue-action"]');
      await host.click();
      const inspector = page.locator(
        '[data-scenario-event-inspector] > summary'
      );
      await expect(inspector).toContainText('1 evento observado');

      await page.evaluate((activeRuntime) => {
        const scenario = document.getElementById('koba-scenario-root');
        const application = document.getElementById(
          `single-spa-application:@koba/scenario-${activeRuntime}`
        );
        const component = document.querySelector<HTMLElement>(
          '[data-koba-scenario-node="continue-action"]'
        );
        const eventInspector = document.querySelector(
          '[data-scenario-event-inspector]'
        );
        if (!scenario || !application || !component || !eventInspector) {
          throw new Error('Checkpoint real do cenário não encontrado.');
        }
        (
          window as typeof window & {
            retainedScenarioCheckpoint?: {
              scenario: Element;
              application: Element;
              component: Element;
              eventInspector: Element;
            };
          }
        ).retainedScenarioCheckpoint = {
          scenario,
          application,
          component,
          eventInspector
        };
        window.scrollTo(0, document.documentElement.scrollHeight);
      }, runtime);
      await expect
        .poll(() => page.evaluate(() => window.scrollY))
        .toBeGreaterThan(0);
      const retainedScrollY = await page.evaluate(() => window.scrollY);

      await page.locator('#koba-context-open').evaluate((node) =>
        (node as HTMLAnchorElement).click()
      );
      await expect(page).toHaveURL(/\/context$/);
      await expect(
        page.getByRole('heading', {
          level: 1,
          name: 'Configurações de validação'
        })
      ).toBeFocused();
      await expect(page.locator('#koba-router-slot')).toHaveAttribute(
        'inert',
        ''
      );

      const assertCheckpoint = async (): Promise<void> => {
        expect(
          await page.evaluate((activeRuntime) => {
            const retained = (
              window as typeof window & {
                retainedScenarioCheckpoint?: {
                  scenario: Element;
                  application: Element;
                  component: Element;
                  eventInspector: Element;
                };
              }
            ).retainedScenarioCheckpoint;
            const currentComponent = document.querySelector<HTMLElement>(
              '[data-koba-scenario-node="continue-action"]'
            );
            return {
              scenario: retained?.scenario.isSameNode(
                document.getElementById('koba-scenario-root')
              ),
              application: retained?.application.isSameNode(
                document.getElementById(
                  `single-spa-application:@koba/scenario-${activeRuntime}`
                )
              ),
              component: retained?.component.isSameNode(currentComponent),
              eventInspector:
                retained?.eventInspector.isSameNode(
                  document.querySelector('[data-scenario-event-inspector]')
                ) &&
                retained.eventInspector.textContent?.includes(
                  '1 evento observado'
                )
            };
          }, runtime)
        ).toEqual({
          scenario: true,
          application: true,
          component: true,
          eventInspector: true
        });
      };

      await assertCheckpoint();
      await page.goBack();
      await expect(page).toHaveURL(
        new RegExp(`\\/scenarios\\/card-action-smoke\\?.*runtime=${runtime}`)
      );
      await expect(page.locator('#koba-context-open')).toBeFocused();
      await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(
        retainedScrollY
      );
      await assertCheckpoint();

      await page.goForward();
      await expect(page).toHaveURL(/\/context$/);
      await assertCheckpoint();
      await page.goBack();
      await expect(page.locator('#koba-context-open')).toBeFocused();
      await assertCheckpoint();
    }
  });

  test('preserva estado interno e eventos dos playgrounds nas três runtimes', async ({
    page
  }) => {
    await routeSource(page, sourceSnapshot());

    for (const runtime of ['wc', 'react', 'angular'] as const) {
      const expectedLabel = `Estado retido em ${runtime}`;
      await page.goto(`/${runtime}/button`);
      const control = page.getByRole('textbox', {
        name: /^label(?: label)?$/
      });
      const host = page.locator('tgr-button').first();
      await expect(control).toBeVisible();
      await expect(host).toBeVisible();
      await control.fill(expectedLabel);
      await expect(control).toHaveValue(expectedLabel);
      await expect
        .poll(() =>
          host.evaluate(
            (node) =>
              (node as HTMLElement & { readonly label?: string }).label
          )
        )
        .toBe(expectedLabel);
      await host.click();
      const eventCounter = page.locator('[data-event-counter="tgrClick"]');
      await expect(eventCounter).toContainText('×1');
      await control.evaluate((node) => {
        node.setAttribute('data-koba-retention-input', '');
      });

      await page.evaluate(() => {
        const input = document.querySelector<HTMLInputElement>(
          '[data-koba-retention-input]'
        );
        const component = document.querySelector('tgr-button');
        const counter = document.querySelector(
          '[data-event-counter="tgrClick"]'
        );
        if (!input || !component || !counter) {
          throw new Error('Estado real do playground não encontrado.');
        }
        (
          window as typeof window & {
            retainedPlaygroundCheckpoint?: {
              input: HTMLInputElement;
              component: Element;
              counter: Element;
            };
          }
        ).retainedPlaygroundCheckpoint = { input, component, counter };
      });

      const assertPlaygroundState = async (): Promise<void> => {
        expect(
          await page.evaluate(() => {
            const retained = (
              window as typeof window & {
                retainedPlaygroundCheckpoint?: {
                  input: HTMLInputElement;
                  component: Element & { readonly label?: string };
                  counter: Element;
                };
              }
            ).retainedPlaygroundCheckpoint;
            const input = document.querySelector<HTMLInputElement>(
              '[data-koba-retention-input]'
            );
            const component = document.querySelector<
              Element & { readonly label?: string }
            >('tgr-button');
            const counter = document.querySelector(
              '[data-event-counter="tgrClick"]'
            );
            return {
              inputIdentity: retained?.input.isSameNode(input),
              inputValue: input?.value,
              componentIdentity: retained?.component.isSameNode(component),
              componentValue: component?.label,
              eventIdentity: retained?.counter.isSameNode(counter),
              eventValue: counter?.textContent?.replace(/\s+/gu, ' ').trim()
            };
          })
        ).toEqual({
          inputIdentity: true,
          inputValue: expectedLabel,
          componentIdentity: true,
          componentValue: expectedLabel,
          eventIdentity: true,
          eventValue: 'tgrClick ×1'
        });
      };

      await page.locator('#koba-context-open').evaluate((node) =>
        (node as HTMLAnchorElement).click()
      );
      await expect(page).toHaveURL(/\/context$/);
      await assertPlaygroundState();
      await page.goBack();
      await expect(page).toHaveURL(
        new RegExp(`\\/${runtime}\\/button(?:\\?|$)`)
      );
      await assertPlaygroundState();
      await page.goForward();
      await expect(page).toHaveURL(/\/context$/);
      await assertPlaygroundState();
      await page.goBack();
      await assertPlaygroundState();
    }
  });

  test('organiza origem, ambiente e runtimes com reflow e sem violações axe', async ({
    page
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await routeSource(page, sourceSnapshot());
    for (const width of [320, 390, 768, 1099, 1100, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(SCENARIO);
      await openContext(page);

      for (const heading of [
        'Origem do Design System',
        'Ambiente do componente',
        'Runtimes da comparação'
      ]) {
        await expect(
          page.getByRole('heading', { level: 2, name: heading })
        ).toBeVisible();
      }
      await expect(
        page.getByText(
          'A runtime é escolhida na própria tela do cenário para manter uma execução por vez.'
        )
      ).toBeVisible();

      const geometry = await page.evaluate(() => ({
        fits:
          document.documentElement.scrollWidth <=
          document.documentElement.clientWidth,
        targets: Array.from(
          document.querySelectorAll<HTMLElement>(
            '#koba-context-main a, #koba-context-main button, #koba-context-main select, #koba-context-main summary, #koba-context-main label:has(input)'
          )
        )
          .filter((node) => !node.closest('[hidden]'))
          .map((node) => ({
            width: node.getBoundingClientRect().width,
            height: node.getBoundingClientRect().height
          }))
      }));
      expect(geometry.fits).toBe(true);
      geometry.targets.forEach(({ width: targetWidth, height }) => {
        expect(targetWidth).toBeGreaterThanOrEqual(48);
        expect(height).toBeGreaterThanOrEqual(48);
      });

      const results = await new AxeBuilder({ page })
        .include('#koba-context-main')
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
        .analyze();
      expect(results.violations, formatViolations(results.violations)).toEqual(
        []
      );
    }
  });

  test('aplica ambiente sem poluir /context e atualiza o retorno', async ({
    page
  }) => {
    await routeSource(page, sourceSnapshot());
    await page.goto(SCENARIO);
    await openContext(page);

    await page.getByRole('combobox', { name: 'Marca' }).selectOption('smiles');
    await expect(page).toHaveURL('http://localhost:9000/context');
    const state = await page.evaluate(() => history.state);
    expect(state.kobaContext.returnUrl).toContain('/scenarios/card-action-smoke');
    expect(state.kobaContext.returnUrl).toContain('env=');
    expect(state.kobaContext.openerId).toBe('koba-context-open');
    expect(state.kobaContext.scrollX).toBe(0);
    expect(typeof state.kobaContext.scrollY).toBe('number');

    await page.reload();
    await expect(page).toHaveURL('http://localhost:9000/context');
    expect(await page.evaluate(() => history.state.kobaContext.openerId)).toBe(
      'koba-context-open'
    );

    await page.getByRole('link', { name: 'Voltar para a validação' }).click();
    await expect(page).toHaveURL(/env=/);
    expect(
      new URL(page.url()).searchParams.get('env')
    ).toContain('smiles');
  });

  test('materializa o ambiente ao voltar e preserva a entrada /context no histórico', async ({
    page
  }) => {
    await routeSource(page, sourceSnapshot());
    await page.goto(SCENARIO);
    await openContext(page);
    await page.getByRole('combobox', { name: 'Marca' }).selectOption('smiles');
    await expect
      .poll(() => page.evaluate(() => history.state.kobaContext.returnUrl))
      .toContain('env=');

    await page.goBack();
    await expect(page).toHaveURL(/\/scenarios\/card-action-smoke\?.*env=/);
    await expect(page.locator('html')).toHaveAttribute('data-brand', 'smiles');

    await page.goForward();
    await expect(page).toHaveURL('http://localhost:9000/context');
    await expect(page.getByRole('combobox', { name: 'Marca' })).toHaveValue(
      'smiles'
    );
  });

  test('foca o título ao sair de /context pela navegação principal', async ({
    page
  }) => {
    await routeSource(page, sourceSnapshot());
    await page.goto('/compare/button');
    await openContext(page);
    await page.getByRole('link', { name: 'Inventário' }).click();

    await expect(page).toHaveURL(/\/inventory/);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Inventário de componentes' })
    ).toBeFocused();
  });

  test('mantém origem read-only em QA e expõe fingerprint completo sem hover', async ({
    page
  }) => {
    const snapshot = sourceSnapshot({ mode: 'build-readonly' });
    await routeSource(page, snapshot);
    await page.goto(SCENARIO);
    await openContext(page);

    await expect(
      page.getByRole('combobox', { name: 'Usar origem' })
    ).toHaveCount(0);
    await expect(
      page.getByRole('button', {
        name: 'Aplicar origem e recarregar Koba'
      })
    ).toHaveCount(0);
    const fingerprint = page.locator('[data-context-page-fingerprint]');
    await expect(fingerprint).toHaveText(snapshot.active.fingerprint);
    expect(await fingerprint.evaluate((node) => getComputedStyle(node).userSelect)).toBe(
      'text'
    );
    await page.getByText(/Proveniência e pacotes/).click();
    await expect(page.locator('[data-context-packages-list]')).toContainText(
      'sha512-package-integrity'
    );
  });

  test('mantém alerta breve na validação e diagnóstico acionável somente na página', async ({
    page
  }) => {
    await routeSource(page, sourceSnapshot({ buildFresh: false }));
    await page.goto(SCENARIO);
    await expect(summary(page)).toContainText('build defasado');
    await expect(summary(page)).toContainText('Build local defasado.');
    await expect(summary(page)).not.toContainText('Recompile o checkout local');
    const reviewSource = summary(page).getByRole('link', {
      name: 'Revisar origem'
    });
    const reviewBox = await reviewSource.boundingBox();
    expect(reviewBox?.width).toBeGreaterThanOrEqual(48);
    expect(reviewBox?.height).toBeGreaterThanOrEqual(48);
    await reviewSource.click();
    await expect(page.getByText('Recompile o checkout local antes de validar.')).toBeVisible();
    await page.getByRole('link', { name: 'Voltar para a validação' }).click();
    await expect(reviewSource).toBeFocused();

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
    await page.goto(SCENARIO);
    await expect(summary(page)).toContainText('atenção necessária');
    await expect(summary(page)).not.toContainText('docs.json ausente');
    await openContext(page);
    await expect(page.getByText('docs.json ausente')).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Tentar novamente' })
    ).toBeVisible();
  });

  test('preserva o mesmo iframe e contentWindow ao configurar viewport fixo', async ({
    page
  }) => {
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
    await routeSource(page, sourceSnapshot());
    await page.goto(`${target.pathname}${target.search}`);
    await expect(page.locator('#koba-viewport-frame')).toBeVisible();
    await page.evaluate(() => {
      const frame = document.getElementById('koba-viewport-frame') as HTMLIFrameElement;
      const state = window as typeof window & {
        retainedFrame?: HTMLIFrameElement;
        retainedFrameWindow?: Window | null;
      };
      state.retainedFrame = frame;
      state.retainedFrameWindow = frame.contentWindow;
    });

    await openContext(page);
    expect(
      await page.evaluate(() => {
        const state = window as typeof window & {
          retainedFrame?: HTMLIFrameElement;
          retainedFrameWindow?: Window | null;
        };
        const current = document.getElementById(
          'koba-viewport-frame'
        ) as HTMLIFrameElement;
        return (
          state.retainedFrame?.isSameNode(current) &&
          state.retainedFrameWindow === current.contentWindow &&
          current.isConnected
        );
      })
    ).toBe(true);

    await page.getByRole('link', { name: 'Voltar para a validação' }).click();
    await expect(page.locator('#koba-viewport-frame')).toBeVisible();
    await expect(
      summary(page).getByRole('link', { name: 'Ambiente e origem' })
    ).toBeFocused();
    await page.waitForTimeout(250);
    await expect(
      summary(page).getByRole('link', { name: 'Ambiente e origem' })
    ).toBeFocused();
  });
});
