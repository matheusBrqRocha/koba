import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const SCENARIO_KEY = 'card-action-smoke';
const scenarioHref = (runtime = 'wc'): string =>
  `/scenarios/${SCENARIO_KEY}?runtime=${runtime}`;

const formatViolations = (
  violations: Awaited<ReturnType<AxeBuilder['analyze']>>['violations']
): string =>
  violations
    .map(
      ({ help, id, nodes }) =>
        `${id}: ${help}\n${nodes.map(({ target }) => `  - ${target.join(' ')}`).join('\n')}`
    )
    .join('\n');

const mountedScenarioApps = (page: Page): Promise<string[]> =>
  page.evaluate(async () => {
    const source = await fetch('/src/koba-root-config.ts').then((response) =>
      response.text()
    );
    const specifier = source.match(
      /from "([^"]*\/single-spa\.js[^\"]*)"/
    )?.[1];
    if (!specifier) {
      throw new Error('Single-SPA dev module URL not found.');
    }
    const load = new Function('specifier', 'return import(specifier)') as (
      specifier: string
    ) => Promise<{
      getMountedApps(): string[];
    }>;
    const singleSpa = await load(specifier);
    return singleSpa
      .getMountedApps()
      .filter((name) => name.startsWith('@koba/scenario-'));
  });

test.describe('cenários públicos de integração', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
  });

  test('abre pelo catálogo, foca após settlement e captura evento real', async ({
    page
  }) => {
    await page.goto('/scenarios');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Cenários de integração' })
    ).toBeVisible();
    await expect(page.locator('[data-koba-route="scenarios"]')).toHaveAttribute(
      'aria-current',
      'page'
    );
    expect(await mountedScenarioApps(page)).toEqual([]);

    const card = page.getByRole('link', {
      name: /Ação em card: abrir cenário em Web Component/
    });
    await card.focus();
    await card.click();
    const title = page.locator('[data-scenario-detail] h1');
    await expect(page.getByRole('status').filter({ hasText: 'Cenário pronto' })).toHaveText(
      'Cenário pronto em Web Component.'
    );
    await expect(title).toBeFocused();
    await expect(page).toHaveTitle(/Ação em card.*Cenário · Koba/);
    expect(await mountedScenarioApps(page)).toEqual(['@koba/scenario-wc']);
    const host = page.locator(
      '[id="single-spa-application:@koba/scenario-wc"]'
    );
    await expect(host).toHaveCount(1);
    expect(
      await host.evaluate((element) =>
        Boolean(element.closest('[data-koba-scenario-mount]'))
      )
    ).toBe(true);

    await page
      .locator('[data-koba-scenario-node="continue-action"]')
      .click();
    await page
      .locator('[data-scenario-event-inspector] > summary')
      .click();
    await expect(page.locator('[data-scenario-event-stream] > li')).toHaveCount(1);
    await expect(page.locator('[data-scenario-event-stream]')).toContainText(
      'tgrClick'
    );
  });

  test('desmonta a runtime anterior antes do novo mount e preserva o seletor', async ({
    page
  }) => {
    await page.goto(scenarioHref());
    await expect(page.getByRole('status').filter({ hasText: 'Cenário pronto' })).toHaveText(
      'Cenário pronto em Web Component.'
    );
    const runtime = page.getByRole('combobox', { name: 'Runtime em execução' });
    await page.evaluate(async () => {
      const source = await fetch('/src/koba-root-config.ts').then((response) =>
        response.text()
      );
      const specifier = source.match(
        /from "([^"]*\/single-spa\.js[^\"]*)"/
      )?.[1];
      if (!specifier) {
        throw new Error('Single-SPA dev module URL not found.');
      }
      const load = new Function('specifier', 'return import(specifier)') as (
        specifier: string
      ) => Promise<{
        getMountedApps(): string[];
      }>;
      const singleSpa = await load(specifier);
      const state = window as Window & {
        __kobaScenarioBarrier?: Array<{
          mounted: string[];
          hosts: string[];
        }>;
      };
      state.__kobaScenarioBarrier = [];
      window.addEventListener(
        'single-spa:before-mount-routing-event',
        () => {
          state.__kobaScenarioBarrier?.push({
            mounted: singleSpa.getMountedApps(),
            hosts: Array.from(
              document.querySelectorAll<HTMLElement>(
                '[id^="single-spa-application:@koba/scenario-"]'
              )
            ).map((host) => host.id)
          });
        },
        { once: true }
      );
    });

    await runtime.focus();
    await runtime.selectOption('react');
    await expect(page.getByRole('status').filter({ hasText: 'Cenário pronto' })).toHaveText(
      'Cenário pronto em React.'
    );

    await expect(runtime).toBeFocused();
    expect(await mountedScenarioApps(page)).toEqual(['@koba/scenario-react']);
    expect(
      await page.evaluate(
        () =>
          (
            window as Window & {
              __kobaScenarioBarrier?: Array<{
                mounted: string[];
                hosts: string[];
              }>;
            }
          ).__kobaScenarioBarrier
      )
    ).toEqual([
      {
        mounted: [],
        hosts: ['single-spa-application:@koba/scenario-react']
      }
    ]);
    await expect(
      page.locator('[id="single-spa-application:@koba/scenario-wc"]')
    ).toHaveCount(0);
    await expect(
      page.locator('[id="single-spa-application:@koba/scenario-react"]')
    ).toHaveCount(1);

    await runtime.selectOption('angular');
    await expect(page.locator('#koba-scenario-status')).toHaveText(
      'Cenário pronto em Angular.'
    );
    await expect(runtime).toBeFocused();
    expect(await mountedScenarioApps(page)).toEqual(['@koba/scenario-angular']);
  });

  test('atualiza ambiente in-place sem trocar host nem anúncio do cenário', async ({
    page
  }) => {
    const target = new URL(scenarioHref('react'), 'http://localhost');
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
    const scenarioStatus = page.locator('#koba-scenario-status');
    await expect(scenarioStatus).toHaveText('Cenário pronto em React.');
    await page.evaluate(() => {
      const host = document.getElementById(
        'single-spa-application:@koba/scenario-react'
      );
      (window as Window & { __kobaScenarioHost?: Element | null }).__kobaScenarioHost =
        host;
    });
    const environment = page.getByRole('region', {
      name: 'Ambiente de validação'
    });
    await expect(environment.locator('[data-environment-runtimes]')).toBeHidden();
    await expect(
      environment.getByRole('combobox', { name: 'Viewport' })
    ).toBeDisabled();
    await expect(
      environment.getByRole('combobox', { name: 'Viewport' })
    ).toHaveValue('fluid');
    await expect(environment).toContainText(
      'Viewports fixos entram na próxima etapa.'
    );

    await environment.getByRole('combobox', { name: 'Marca' }).selectOption('smiles');
    await expect(environment.getByRole('status')).toContainText(
      'Ambiente do cenário atualizado: Smiles'
    );

    expect(
      await page.evaluate(() => {
        const state = window as Window & { __kobaScenarioHost?: Element | null };
        return (
          state.__kobaScenarioHost ===
          document.getElementById('single-spa-application:@koba/scenario-react')
        );
      })
    ).toBe(true);
    await expect(scenarioStatus).toHaveText('Cenário pronto em React.');
    expect(await mountedScenarioApps(page)).toEqual(['@koba/scenario-react']);

    await page.getByRole('link', { name: 'Inventário' }).click();
    const destination = new URL(page.url());
    expect(destination.pathname).toBe('/inventory');
    expect(destination.searchParams.get('runtime')).toBeNull();
    expect(destination.searchParams.get('env')).toContain('"brand":"smiles"');
    expect(destination.searchParams.get('env')).toContain('"viewport":"mobile"');
    await expect(
      environment.getByRole('combobox', { name: 'Viewport' })
    ).toBeEnabled();
    await expect(
      environment.getByRole('combobox', { name: 'Viewport' })
    ).toHaveValue('mobile');
  });

  test('restaura a runtime por back/forward sem perder exclusividade', async ({
    page
  }) => {
    await page.goto(scenarioHref());
    const runtime = page.getByRole('combobox', { name: 'Runtime em execução' });
    await expect(page.locator('#koba-scenario-status')).toHaveText(
      'Cenário pronto em Web Component.'
    );
    await runtime.focus();
    await runtime.selectOption('react');
    await expect(page.locator('#koba-scenario-status')).toHaveText(
      'Cenário pronto em React.'
    );

    await page.goBack();
    await expect(page).toHaveURL(new RegExp(`${SCENARIO_KEY}\\?runtime=wc`));
    await expect(page.locator('#koba-scenario-status')).toHaveText(
      'Cenário pronto em Web Component.'
    );
    expect(await mountedScenarioApps(page)).toEqual(['@koba/scenario-wc']);

    await page.goForward();
    await expect(page).toHaveURL(new RegExp(`${SCENARIO_KEY}\\?runtime=react`));
    await expect(page.locator('#koba-scenario-status')).toHaveText(
      'Cenário pronto em React.'
    );
    expect(await mountedScenarioApps(page)).toEqual(['@koba/scenario-react']);
  });

  test('bloqueia runtime canônica indisponível sem montar adapter', async ({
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
      const card = manifest.components.find(
        (component) => component.key === 'card'
      )!;
      card.runtimes.angular = {
        available: false,
        reason: 'Wrapper Angular ausente no artefato.'
      };
      await route.fulfill({
        response,
        contentType: 'application/json',
        body: JSON.stringify(manifest)
      });
    });

    await page.goto(scenarioHref('angular'));

    const runtime = page.getByRole('combobox', { name: 'Runtime em execução' });
    await expect(runtime).toHaveValue('angular');
    await expect(runtime.locator('option[value="angular"]')).toBeDisabled();
    await expect(page.locator('#koba-scenario-status')).toHaveText(
      'Execução bloqueada em Angular.'
    );
    expect(await mountedScenarioApps(page)).toEqual([]);
  });

  test('avisa runtime inválida uma vez antes de executar o default canônico', async ({
    page
  }) => {
    await page.addInitScript(() => {
      const state = window as Window & { __kobaRuntimeWarnings?: string[] };
      state.__kobaRuntimeWarnings = [];
      const observe = (): void => {
        new MutationObserver((mutations) => {
          const statusChanged = mutations.some((mutation) => {
            const target =
              mutation.target instanceof Element
                ? mutation.target
                : mutation.target.parentElement;
            return Boolean(
              target?.matches('[data-environment-status]') ||
                target?.closest('[data-environment-status]')
            );
          });
          if (!statusChanged) {
            return;
          }
          const message = document.querySelector<HTMLElement>(
            '[data-environment-status]'
          )?.textContent;
          if (message?.startsWith('Runtime inválida')) {
            state.__kobaRuntimeWarnings?.push(message);
          }
        }).observe(document.documentElement, {
          childList: true,
          characterData: true,
          subtree: true
        });
      };
      if (document.documentElement) {
        observe();
      } else {
        document.addEventListener('DOMContentLoaded', observe, { once: true });
      }
    });

    await page.goto(`/scenarios/${SCENARIO_KEY}?runtime=vue`);
    await expect(page).toHaveURL(new RegExp(`${SCENARIO_KEY}\\?runtime=wc`));
    await expect(page.locator('#koba-scenario-status')).toHaveText(
      'Cenário pronto em Web Component.'
    );
    await expect(
      page.getByRole('region', { name: 'Ambiente de validação' }).getByRole('status')
    ).toHaveText('Runtime inválida. O cenário foi aberto em Web Component.');
    expect(
      await page.evaluate(
        () =>
          (
            window as Window & { __kobaRuntimeWarnings?: string[] }
          ).__kobaRuntimeWarnings
      )
    ).toEqual(['Runtime inválida. O cenário foi aberto em Web Component.']);
  });

  test('distingue manifesto indisponível no deep link e mantém zero runtimes', async ({
    page
  }) => {
    await page.route('**/koba-manifest.json', (route) =>
      route.fulfill({ status: 503, body: 'manifest unavailable' })
    );

    await page.goto(scenarioHref());

    await expect(
      page.getByRole('heading', { level: 1, name: 'Cenários indisponíveis' })
    ).toBeFocused();
    await expect(page.locator('#koba-scenario-status')).toHaveText(
      'Execução bloqueada. O manifesto do artefato está indisponível.'
    );
    await expect(page).toHaveTitle('Cenários indisponíveis · Koba');
    expect(await mountedScenarioApps(page)).toEqual([]);
  });

  test('canonicaliza reload, falha fechado no unknown e mantém o host no canvas', async ({
    page
  }) => {
    await page.goto(`/scenarios/${SCENARIO_KEY}`);
    await expect(page).toHaveURL(new RegExp(`${SCENARIO_KEY}\\?runtime=wc`));
    await expect(page.locator('#koba-scenario-status')).toHaveText(
      'Cenário pronto em Web Component.'
    );
    expect(
      await page
        .locator('[id="single-spa-application:@koba/scenario-wc"]')
        .evaluate((element) =>
          Boolean(element.closest('[data-koba-scenario-mount]'))
        )
    ).toBe(true);

    await page.goto('/scenarios/inexistente?runtime=wc');
    const unknownTitle = page.getByRole('heading', {
      level: 1,
      name: 'Cenário não encontrado'
    });
    await expect(unknownTitle).toBeFocused();
    await expect(page.locator('#koba-scenario-status')).toHaveText(
      'Execução bloqueada. Confira o link do cenário ou volte ao catálogo.'
    );
    expect(await mountedScenarioApps(page)).toEqual([]);
    await expect(
      page.locator('[id^="single-spa-application:@koba/scenario-"]')
    ).toHaveCount(0);
  });

  test('não cria overflow, mantém o ativo visível e passa axe em catálogo, detalhe e unknown', async ({
    page
  }) => {
    for (const width of [320, 768, 980, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto('/scenarios');
      const geometry = await page.evaluate(() => {
        const navigation = document.querySelector('.koba-header__nav')!;
        const active = navigation.querySelector('[aria-current="page"]')!;
        const navigationRect = navigation.getBoundingClientRect();
        const activeRect = active.getBoundingClientRect();
        return {
          documentFits:
            document.documentElement.scrollWidth <=
            document.documentElement.clientWidth,
          activeVisible:
            activeRect.left >= navigationRect.left - 1 &&
            activeRect.right <= navigationRect.right + 1
        };
      });
      expect(geometry).toEqual({ documentFits: true, activeVisible: true });
    }

    await page.goto(scenarioHref());
    await expect(page.locator('#koba-scenario-status')).toHaveText(
      'Cenário pronto em Web Component.'
    );
    expect(
      await page
        .locator('.koba-environment-form[data-scenario-mode="true"]')
        .evaluate((form) =>
          getComputedStyle(form).gridTemplateColumns.trim().split(/\s+/).length
        )
    ).toBe(5);

    for (const href of [
      '/scenarios',
      scenarioHref(),
      '/scenarios/inexistente?runtime=wc'
    ]) {
      await page.goto(href);
      await expect(page.locator('.koba-scenario-screen__title')).toBeVisible();
      if (href === scenarioHref()) {
        await expect(page.locator('#koba-scenario-status')).toHaveText(
          'Cenário pronto em Web Component.'
        );
      } else if (href.includes('inexistente')) {
        await expect(page.locator('#koba-scenario-status')).toHaveText(
          'Execução bloqueada. Confira o link do cenário ou volte ao catálogo.'
        );
      }
      const results = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
        .analyze();
      expect(results.violations, formatViolations(results.violations)).toEqual([]);
    }
  });
});
