import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const SCENARIO_KEY = 'card-action-smoke';
const scenarioHref = (runtime = 'wc'): string =>
  `/scenarios/${SCENARIO_KEY}?runtime=${runtime}`;

const fixedScenarioHref = (
  runtime: 'wc' | 'react' | 'angular' = 'wc',
  locale: 'pt-BR' | 'en-US' | 'es' = 'pt-BR',
  scenarioKey = SCENARIO_KEY,
  viewport: 'mobile' | 'tablet' | 'desktop' = 'mobile'
): string => {
  const target = new URL(
    `/scenarios/${scenarioKey}?runtime=${runtime}`,
    'http://localhost'
  );
  target.searchParams.set(
    'env',
    JSON.stringify({
      version: 3,
      brand: 'gol',
      theme: 'light',
      locale,
      viewport,
      grid: false,
      runtimes: ['wc', 'react', 'angular']
    })
  );
  return `${target.pathname}${target.search}`;
};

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

const openValidationContext = async (page: Page) => {
  const context = page.getByRole('region', {
    name: 'Origem ativa e acesso ao ambiente'
  });
  await context
    .getByRole('link', { name: 'Ambiente e origem' })
    .click();
  const dialog = page.locator('#koba-context-main');
  await expect(
    dialog.getByRole('heading', { level: 1, name: 'Configurações de validação' })
  ).toBeFocused();
  return { context, dialog, status: dialog.getByRole('status') };
};

test.describe('cenários públicos de integração', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
  });

  test('prioriza o alvo real na primeira dobra com disclosure técnico', async ({
    page
  }) => {
    for (const viewport of [
      { width: 320, height: 900, maxMountTop: 630, minVisible: 270 },
      { width: 390, height: 844, maxMountTop: 630, minVisible: 214 },
      { width: 1440, height: 900, maxMountTop: 600, minVisible: 48 }
    ]) {
      await page.setViewportSize(viewport);
      await page.goto(scenarioHref());
      await expect(page.locator('#koba-scenario-status')).toHaveText(
        'Pronto para validar em Web Component.'
      );
      await expect(
        page.getByRole('heading', { level: 2, name: 'Área de validação' })
      ).toBeVisible();
      const pageTitle = page.getByRole('heading', {
        level: 1,
        name: 'Ação em card'
      });
      await expect(pageTitle).toBeFocused();
      await page.keyboard.press('Tab');
      await expect(
        page.getByRole('combobox', { name: 'Runtime em execução' })
      ).toBeFocused();
      await page.keyboard.press('Tab');
      expect(
        await page.evaluate(() =>
          Boolean(
            document.activeElement?.closest('[data-koba-scenario-mount]')
          )
        )
      ).toBe(true);
      await pageTitle.focus();
      await expect(pageTitle).toBeFocused();
      await expect(
        page.locator('.koba-scenario-detail__header .koba-scenario-screen__eyebrow')
      ).toHaveCount(0);
      const technical = page.locator('[data-scenario-technical-details]');
      await expect(technical).not.toHaveAttribute('open', '');
      await expect(technical.locator('summary')).toContainText(
        'Detalhes técnicos · 3 componentes · 4 instâncias'
      );
      await expect(
        technical.locator('[data-scenario-metadata="runtime"], [data-scenario-metadata="readiness"]')
      ).toHaveCount(0);

      const geometry = await page.evaluate(() => {
        const mount = document.querySelector<HTMLElement>(
          '[data-koba-scenario-mount]'
        )!;
        const node = document.querySelector<HTMLElement>(
          '[data-koba-scenario-node]'
        )!;
        const canvas = document.querySelector<HTMLElement>(
          '.koba-scenario-canvas'
        )!;
        const scenario = document.querySelector<HTMLElement>(
          '.koba-scenario-detail'
        )!;
        const main = document.getElementById('koba-main-content')!;
        const pageTitle = document.querySelector<HTMLElement>(
          '[data-scenario-detail] h1'
        )!;
        const inspectorSummary = document.querySelector<HTMLElement>(
          '[data-scenario-event-inspector] > summary'
        )!;
        const technicalSummary = document.querySelector<HTMLElement>(
          '[data-scenario-technical-details] > summary'
        )!;
        const mountRect = mount.getBoundingClientRect();
        const nodeRect = node.getBoundingClientRect();
        const titleStyle = getComputedStyle(pageTitle);
        return {
          mountTop: mountRect.top,
          mountWidth: mountRect.width,
          mountHeight: mountRect.height,
          mountVisible: Math.max(
            0,
            Math.min(window.innerHeight, mountRect.bottom) -
              Math.max(0, mountRect.top)
          ),
          nodeVisible: Math.max(
            0,
            Math.min(window.innerHeight, nodeRect.bottom) -
              Math.max(0, nodeRect.top)
          ),
          nodeHeight: nodeRect.height,
          bodyBackground: getComputedStyle(document.body).backgroundImage,
          mainBackground: getComputedStyle(main).backgroundImage,
          scenarioBackground: getComputedStyle(scenario).backgroundImage,
          canvasBackground: getComputedStyle(canvas).backgroundImage,
          titleBorderWidth: titleStyle.borderTopWidth,
          titleBoxShadow: titleStyle.boxShadow,
          titleDecoration: titleStyle.textDecorationLine,
          inspectorSummaryShadow: getComputedStyle(inspectorSummary).boxShadow,
          technicalSummaryShadow: getComputedStyle(technicalSummary).boxShadow
        };
      });
      expect(geometry.mountTop).toBeLessThanOrEqual(viewport.maxMountTop);
      if (viewport.width <= 390) {
        expect(geometry.mountWidth).toBeGreaterThanOrEqual(
          viewport.width - 72
        );
      }
      expect(geometry.mountVisible).toBeGreaterThanOrEqual(
        Math.min(viewport.minVisible, geometry.mountHeight)
      );
      expect(geometry.nodeVisible).toBeGreaterThanOrEqual(
        Math.min(48, geometry.nodeHeight)
      );
      expect(geometry.bodyBackground).toBe('none');
      expect(geometry.mainBackground).toBe('none');
      expect(geometry.scenarioBackground).toBe('none');
      expect(geometry.canvasBackground).not.toBe('none');
      expect(geometry.titleBorderWidth).toBe('0px');
      expect(geometry.titleBoxShadow).toBe('none');
      expect(geometry.titleDecoration).toContain('underline');
      expect(geometry.inspectorSummaryShadow).toBe('none');
      expect(geometry.technicalSummaryShadow).toBe('none');

      if (viewport.width === 1440) {
        await technical.locator('summary').click();
        await expect(technical).toHaveAttribute('open', '');
        await expect(technical.locator('dt')).toHaveText([
          'Schema',
          'Componentes',
          'Instâncias',
          'Artefato'
        ]);
        await expect(technical).toContainText(
          'Apenas uma runtime é executada por vez.'
        );
        expect(
          await technical.evaluate((details) =>
            details.contains(document.getElementById('koba-scenario-status'))
          )
        ).toBe(false);
        const accessibility = await new AxeBuilder({ page })
          .include('[data-scenario-detail]')
          .analyze();
        expect(
          accessibility.violations,
          formatViolations(accessibility.violations)
        ).toEqual([]);
      }
    }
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
    await expect(page.getByRole('status').filter({ hasText: 'Pronto para validar' })).toHaveText(
      'Pronto para validar em Web Component.'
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
    await expect(page.getByRole('status').filter({ hasText: 'Pronto para validar' })).toHaveText(
      'Pronto para validar em Web Component.'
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
    await expect(page.getByRole('status').filter({ hasText: 'Pronto para validar' })).toHaveText(
      'Pronto para validar em React.'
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
      'Pronto para validar em Angular.'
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
        viewport: 'fluid',
        grid: false,
        runtimes: ['wc', 'react', 'angular']
      })
    );
    await page.goto(`${target.pathname}${target.search}`);
    const scenarioStatus = page.locator('#koba-scenario-status');
    await expect(scenarioStatus).toHaveText('Pronto para validar em React.');
    await page.evaluate(() => {
      const host = document.getElementById(
        'single-spa-application:@koba/scenario-react'
      );
      (window as Window & { __kobaScenarioHost?: Element | null }).__kobaScenarioHost =
        host;
    });
    const { dialog: environment, status: environmentStatus } =
      await openValidationContext(page);
    await expect(environment.locator('[data-context-runtime-controls]')).toBeHidden();
    await expect(
      environment.getByRole('combobox', { name: 'Viewport' })
    ).toBeEnabled();
    await expect(
      environment.getByRole('combobox', { name: 'Viewport' })
    ).toHaveValue('fluid');
    await expect(environment).not.toContainText(
      'Viewports fixos entram na próxima etapa.'
    );

    await environment.getByRole('combobox', { name: 'Marca' }).selectOption('smiles');
    await expect(environmentStatus).toContainText(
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
    await expect(scenarioStatus).toHaveText('Pronto para validar em React.');
    expect(await mountedScenarioApps(page)).toEqual(['@koba/scenario-react']);

    await page.getByRole('link', { name: 'Voltar para a validação' }).click();
    await page.getByRole('link', { name: 'Inventário' }).click();
    const destination = new URL(page.url());
    expect(destination.pathname).toBe('/inventory');
    expect(destination.searchParams.get('runtime')).toBeNull();
    expect(destination.searchParams.get('env')).toContain('"brand":"smiles"');
    expect(destination.searchParams.get('env')).toContain('"viewport":"fluid"');
    const { dialog: contextPage } = await openValidationContext(page);
    const fullEnvironment = contextPage.getByRole('region', {
      name: 'Ambiente do componente'
    });
    await expect(
      fullEnvironment.getByRole('combobox', { name: 'Viewport' })
    ).toBeEnabled();
    await expect(
      fullEnvironment.getByRole('combobox', { name: 'Viewport' })
    ).toHaveValue('fluid');
  });

  test('valida WC, React e Angular no viewport fixo com URL, ambiente, foco e axe correlacionados', async ({
    page
  }) => {
    await page.goto(fixedScenarioHref());
    const viewportStatus = page.locator('[data-viewport-status]');
    const iframe = page.locator('#koba-viewport-frame');
    const frame = page.frameLocator('#koba-viewport-frame');
    const scenarioStatus = frame.locator('#koba-scenario-status');

    await expect(viewportStatus).toContainText('Mobile · 390 × 844 aplicado');
    await expect(viewportStatus).not.toHaveAttribute('role');
    await expect(viewportStatus).not.toHaveAttribute('aria-live');
    await expect(iframe).toHaveAttribute(
      'title',
      /Ação em card.*Web Component.*Mobile/
    );
    await expect(scenarioStatus).toHaveText(
      'Pronto para validar em Web Component.'
    );
    await expect
      .poll(() =>
        frame.locator('body').evaluate(() => ({
          tag: document.activeElement?.tagName,
          text: document.activeElement?.textContent?.trim()
        }))
      )
      .toMatchObject({
        tag: 'H1',
        text: expect.stringContaining('Ação em card')
      });
    expect(await mountedScenarioApps(page)).toEqual([]);
    await expect(
      page.locator('[id^="single-spa-application:@koba/scenario-"]')
    ).toHaveCount(0);
    await expect(
      frame.locator('[id="single-spa-application:@koba/scenario-wc"]')
    ).toHaveCount(1);
    await iframe.evaluate((element) => {
      element.setAttribute('data-scenario-frame', 'preserved');
    });

    const runtime = frame.getByRole('combobox', {
      name: 'Runtime em execução'
    });
    await runtime.focus();
    await runtime.selectOption('react');
    await expect(page).toHaveURL(new RegExp(`${SCENARIO_KEY}.*runtime=react`));
    await expect(scenarioStatus).toHaveText('Pronto para validar em React.');
    await expect(runtime).toHaveValue('react');
    await expect(runtime).toBeFocused();
    await expect(iframe).toHaveAttribute('data-scenario-frame', 'preserved');
    await expect(
      frame.locator('[id="single-spa-application:@koba/scenario-react"]')
    ).toHaveCount(1);
    await frame
      .locator('[id="single-spa-application:@koba/scenario-react"]')
      .evaluate((element) => {
        element.setAttribute('data-preserved-host', 'true');
      });

    const { dialog: environment, status: environmentStatus } =
      await openValidationContext(page);
    await environment
      .getByRole('combobox', { name: 'Idioma do componente' })
      .selectOption('en-US');
    await expect(environmentStatus).toContainText('en-US');
    await environment
      .getByRole('combobox', { name: 'Marca' })
      .selectOption('smiles');
    await expect(environmentStatus).toContainText('Smiles');
    await environment.getByRole('checkbox', { name: 'Grid' }).check();
    await page.getByRole('link', { name: 'Voltar para a validação' }).click();
    await expect(scenarioStatus).toHaveText('Pronto para validar em React.');
    await expect(frame.locator('[data-preserved-host="true"]')).toHaveCount(1);
    await expect(frame.locator('html')).toHaveAttribute(
      'data-koba-locale',
      'en-US'
    );
    await expect(frame.locator('body')).toHaveAttribute(
      'data-tgr-brand',
      'smiles'
    );
    await expect(
      frame.locator('.koba-scenario-canvas > .koba-grid-overlay')
    ).toBeVisible();
    await expect(
      frame.locator('.koba-scenario-canvas > .koba-grid-overlay > span')
    ).toHaveCount(12);

    await runtime.focus();
    await runtime.selectOption('angular');
    await expect(page).toHaveURL(
      new RegExp(`${SCENARIO_KEY}.*runtime=angular`)
    );
    await expect(scenarioStatus).toHaveText('Pronto para validar em Angular.');
    await expect(runtime).toBeFocused();
    const { dialog: updatedEnvironment } = await openValidationContext(page);
    await updatedEnvironment
      .getByRole('combobox', { name: 'Idioma do componente' })
      .selectOption('es');
    await page.getByRole('link', { name: 'Voltar para a validação' }).click();
    await expect(frame.locator('html')).toHaveAttribute('data-koba-locale', 'es');
    await expect(runtime).toHaveValue('angular');
    expect(await mountedScenarioApps(page)).toEqual([]);
    await expect(
      frame.locator('[id^="single-spa-application:@koba/scenario-"]')
    ).toHaveCount(1);

    const urlParity = await page.evaluate(() => {
      const parent = new URL(window.location.href);
      const child = new URL(
        document.querySelector<HTMLIFrameElement>('#koba-viewport-frame')!
          .contentWindow!.location.href
      );
      return {
        parent: [parent.pathname, parent.searchParams.get('runtime')],
        child: [child.pathname, child.searchParams.get('runtime')],
        childViewport: (
          JSON.parse(child.searchParams.get('env')!) as {
            viewport: string;
          }
        ).viewport
      };
    });
    expect(urlParity).toEqual({
      parent: [`/scenarios/${SCENARIO_KEY}`, 'angular'],
      child: [`/scenarios/${SCENARIO_KEY}`, 'angular'],
      childViewport: 'mobile'
    });

    const parentAxe = await new AxeBuilder({ page })
      .exclude('#koba-viewport-frame')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(
      parentAxe.violations,
      formatViolations(parentAxe.violations)
    ).toEqual([]);
    const frameAxe = await new AxeBuilder({ page })
      .include('#koba-viewport-frame')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(
      frameAxe.violations,
      formatViolations(frameAxe.violations)
    ).toEqual([]);
  });

  test('mantém o canvas do cenário na primeira dobra em todos os presets fixos e parent estreito', async ({
    page
  }) => {
    await page.setViewportSize({ width: 320, height: 900 });
    const presets = [
      { name: 'mobile', width: 390, height: 844 },
      { name: 'tablet', width: 768, height: 1024 },
      { name: 'desktop', width: 1440, height: 900 }
    ] as const;

    for (const preset of presets) {
      await page.goto(
        fixedScenarioHref('wc', 'pt-BR', SCENARIO_KEY, preset.name)
      );
      const frame = page.frameLocator('#koba-viewport-frame');
      await expect(frame.locator('#koba-scenario-status')).toHaveText(
        'Pronto para validar em Web Component.'
      );

      const frameMetrics = await frame.locator('body').evaluate(() => {
        const mount = document.querySelector('[data-koba-scenario-mount]');
        const canvas = document.querySelector('.koba-scenario-canvas');
        if (!(mount instanceof HTMLElement) || !(canvas instanceof HTMLElement)) {
          throw new Error('Canvas do cenário não encontrado.');
        }
        return {
          width: window.innerWidth,
          height: window.innerHeight,
          mountTop: mount.getBoundingClientRect().top,
          canvasTop: canvas.getBoundingClientRect().top
        };
      });
      expect(frameMetrics.width).toBe(preset.width);
      expect(frameMetrics.height).toBe(preset.height);
      expect(frameMetrics.canvasTop).toBeLessThan(frameMetrics.height * 0.35);
      expect(frameMetrics.mountTop).toBeLessThan(frameMetrics.height * 0.5);

      const technical = frame.locator('[data-scenario-technical-details]');
      await expect(technical.locator('summary')).toBeVisible();
      await expect(technical).not.toHaveAttribute('open', '');
      await technical.locator('summary').click();
      await expect(technical).toHaveAttribute('open', '');
      await expect(technical.locator('dt')).toHaveText([
        'Schema',
        'Componentes',
        'Instâncias',
        'Artefato'
      ]);

      const parentMetrics = await page.evaluate(() => {
        const scroller = document.querySelector('.koba-viewport__scroller');
        if (!(scroller instanceof HTMLElement)) {
          throw new Error('Scroller do viewport não encontrado.');
        }
        return {
          documentWidth: document.documentElement.scrollWidth,
          viewportWidth: document.documentElement.clientWidth,
          scrollerWidth: scroller.scrollWidth,
          scrollerClientWidth: scroller.clientWidth
        };
      });
      expect(parentMetrics.documentWidth).toBe(parentMetrics.viewportWidth);
      expect(parentMetrics.scrollerWidth).toBeGreaterThanOrEqual(
        parentMetrics.scrollerClientWidth
      );
    }
  });

  test('confirma unknown no viewport fixo sem timeout nem runtime local', async ({
    page
  }) => {
    await page.goto(fixedScenarioHref('wc', 'pt-BR', 'inexistente'));
    const frame = page.frameLocator('#koba-viewport-frame');
    const title = frame.getByRole('heading', {
      level: 1,
      name: 'Cenário não encontrado'
    });

    await expect(title).toBeVisible();
    await expect(frame.locator('#koba-scenario-status')).toHaveText(
      'Execução bloqueada. Confira o link do cenário ou volte ao catálogo.'
    );
    await expect(page.locator('[data-viewport-status]')).toContainText(
      'Mobile · 390 × 844 aplicado'
    );
    await expect
      .poll(() =>
        frame
          .locator('body')
          .evaluate(() => document.activeElement?.textContent)
      )
      .toContain('Cenário não encontrado');
    expect(await mountedScenarioApps(page)).toEqual([]);
    await expect(
      frame.locator('[id^="single-spa-application:@koba/scenario-"]')
    ).toHaveCount(0);
  });

  test('preserva runtime, locale e foco estável no reload e histórico do parent fixed', async ({
    page
  }) => {
    await page.goto(fixedScenarioHref());
    let frame = page.frameLocator('#koba-viewport-frame');
    await expect(frame.locator('#koba-scenario-status')).toHaveText(
      'Pronto para validar em Web Component.'
    );
    let runtime = frame.getByRole('combobox', {
      name: 'Runtime em execução'
    });
    await runtime.focus();
    await runtime.selectOption('react');
    await expect(page).toHaveURL(new RegExp(`${SCENARIO_KEY}.*runtime=react`));
    await expect(frame.locator('#koba-scenario-status')).toHaveText(
      'Pronto para validar em React.'
    );
    await expect(runtime).toBeFocused();

    await page.goBack();
    await expect(page).toHaveURL(new RegExp(`${SCENARIO_KEY}.*runtime=wc`));
    await expect(frame.locator('#koba-scenario-status')).toHaveText(
      'Pronto para validar em Web Component.'
    );
    await expect(runtime).toHaveValue('wc');
    await expect(runtime).toBeFocused();

    await page.goForward();
    await expect(page).toHaveURL(new RegExp(`${SCENARIO_KEY}.*runtime=react`));
    await expect(frame.locator('#koba-scenario-status')).toHaveText(
      'Pronto para validar em React.'
    );
    await expect(runtime).toHaveValue('react');
    await expect(runtime).toBeFocused();
    const { dialog: environment } = await openValidationContext(page);
    await environment
      .getByRole('combobox', { name: 'Idioma do componente' })
      .selectOption('en-US');
    await page.getByRole('link', { name: 'Voltar para a validação' }).click();
    await expect(frame.locator('html')).toHaveAttribute(
      'data-koba-locale',
      'en-US'
    );

    await page.reload();
    frame = page.frameLocator('#koba-viewport-frame');
    runtime = frame.getByRole('combobox', { name: 'Runtime em execução' });
    await expect(frame.locator('#koba-scenario-status')).toHaveText(
      'Pronto para validar em React.'
    );
    await expect(runtime).toHaveValue('react');
    await expect(frame.locator('html')).toHaveAttribute(
      'data-koba-locale',
      'en-US'
    );
    expect(await mountedScenarioApps(page)).toEqual([]);
  });

  test('restaura a runtime por back/forward sem perder exclusividade', async ({
    page
  }) => {
    await page.goto(scenarioHref());
    const runtime = page.getByRole('combobox', { name: 'Runtime em execução' });
    await expect(page.locator('#koba-scenario-status')).toHaveText(
      'Pronto para validar em Web Component.'
    );
    await runtime.focus();
    await runtime.selectOption('react');
    await expect(page.locator('#koba-scenario-status')).toHaveText(
      'Pronto para validar em React.'
    );

    await page.goBack();
    await expect(page).toHaveURL(new RegExp(`${SCENARIO_KEY}\\?runtime=wc`));
    await expect(page.locator('#koba-scenario-status')).toHaveText(
      'Pronto para validar em Web Component.'
    );
    expect(await mountedScenarioApps(page)).toEqual(['@koba/scenario-wc']);

    await page.goForward();
    await expect(page).toHaveURL(new RegExp(`${SCENARIO_KEY}\\?runtime=react`));
    await expect(page.locator('#koba-scenario-status')).toHaveText(
      'Pronto para validar em React.'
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
              target?.matches(
                '[data-environment-status],.koba-context-summary__status'
              ) ||
                target?.closest(
                  '[data-environment-status],.koba-context-summary__status'
                )
            );
          });
          if (!statusChanged) {
            return;
          }
          const message = document.querySelector<HTMLElement>(
            '[data-environment-status],.koba-context-summary__status'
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
      'Pronto para validar em Web Component.'
    );
    await expect(
      page
        .getByRole('region', { name: 'Origem ativa e acesso ao ambiente' })
        .getByRole('status')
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
      'Pronto para validar em Web Component.'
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
      'Pronto para validar em Web Component.'
    );
    const { dialog: contextDialog } = await openValidationContext(page);
    expect(
      await contextDialog
        .locator('.koba-context-page__layout')
        .evaluate((form) =>
          getComputedStyle(form).gridTemplateColumns.trim().split(/\s+/).length
        )
    ).toBe(2);

    for (const href of [
      '/scenarios',
      scenarioHref(),
      '/scenarios/inexistente?runtime=wc'
    ]) {
      await page.goto(href);
      await expect(page.locator('.koba-scenario-screen__title')).toBeVisible();
      if (href === scenarioHref()) {
        await expect(page.locator('#koba-scenario-status')).toHaveText(
          'Pronto para validar em Web Component.'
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
