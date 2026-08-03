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

test.describe('comparação WC, React e Angular', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/compare/button');
    await expect(page.getByRole('heading', { level: 1, name: /Button/ })).toBeVisible();
    await expect(page.locator('.koba-compare__pane')).toHaveCount(3);
    await expect(page.locator('.koba-wc-compare')).toBeVisible();
  });

  test('mantém WC, React e Angular na ordem de leitura e aplica o mesmo estado', async ({
    page
  }) => {
    const panes = page.locator('.koba-compare__pane');
    await expect(panes.nth(0)).toHaveClass(/koba-compare__pane--wc/);
    await expect(panes.nth(1)).toHaveClass(/koba-compare__pane--react/);
    await expect(panes.nth(2)).toHaveClass(/koba-compare__pane--angular/);

    await page.locator('.koba-compare-panel__summary').click();
    await page.locator('[data-compare-prop="label"]').fill('Comprar agora');

    await expect
      .poll(() =>
        page
          .locator('.koba-compare__pane tgr-button')
          .evaluateAll((hosts) =>
            hosts.map((host) => (host as HTMLElement & { label?: string }).label)
          )
      )
      .toEqual(['Comprar agora', 'Comprar agora', 'Comprar agora']);
  });

  test('mantém o Storybook como referência externa, sem ação aninhada nos cards', async ({
    page
  }) => {
    const storybook = page.getByRole('link', {
      name: 'abrir Button no Storybook (abre em nova aba)'
    });

    await expect(storybook).toHaveAttribute('target', '_blank');
    await expect(storybook).toHaveAttribute('rel', 'noreferrer');
    await expect(storybook).toHaveAttribute(
      'href',
      /storybook\/index\.html\?path=\/story\/action-button--default/
    );
    expect((await storybook.boundingBox())?.height).toBeGreaterThanOrEqual(48);
    await expect(storybook.locator('.koba-external-link__icon')).toHaveText('↗');
    await storybook.focus();
    await expect(storybook).toBeFocused();
    expect(
      await storybook.evaluate((element) => getComputedStyle(element).outlineStyle)
    ).not.toBe('none');
    await page.goto('/compare');
    await expect(page.locator('.koba-catalog-card')).toHaveCount(4);
    await expect(page.locator('.koba-catalog-card button')).toHaveCount(0);
  });

  test('apresenta o mesmo estado vazio acessível nos três Event Inspectors', async ({ page }) => {
    const panes = page.locator('.koba-compare__pane');

    for (let index = 0; index < 3; index += 1) {
      const inspector = panes.nth(index).locator('[data-event-inspector]');
      await expect(inspector.getByRole('heading', { name: 'Event Inspector' })).toBeVisible();
      await expect(inspector.getByRole('status')).toHaveText('Nenhum evento disparado ainda.');
      await expect(inspector.getByRole('button', { name: 'Limpar eventos' })).toHaveCount(0);
    }
  });

  test('captura e apresenta o mesmo contrato de evento nos três runtimes', async ({ page }) => {
    const panes = page.locator('.koba-compare__pane');

    for (let index = 0; index < 3; index += 1) {
      await panes.nth(index).locator('tgr-button').click();
    }

    await expect(page.locator('[data-event-inspector]')).toHaveCount(3);

    for (let index = 0; index < 3; index += 1) {
      const inspector = panes.nth(index).locator('[data-event-inspector]');

      await expect(inspector.getByRole('heading', { name: 'Event Inspector' })).toBeVisible();
      await expect(inspector.getByRole('button', { name: 'Limpar eventos' })).toBeVisible();
      await expect(inspector.locator('[data-event-counter="tgrClick"]')).toHaveText('tgrClick ×1');
      await expect(inspector.locator('[data-last-event]')).toHaveText('Último evento: tgrClick');
      await expect(inspector.locator('[data-event-entry]')).toHaveCount(1);
      await expect(inspector.locator('[data-event-detail]')).toHaveText(
        '{"clicked":true,"originalEvent":{"isTrusted":true}}'
      );
    }
  });

  test('mantém o payload legível e sem truncamento nos três Event Inspectors', async ({ page }) => {
    const panes = page.locator('.koba-compare__pane');

    for (let index = 0; index < 3; index += 1) {
      await panes.nth(index).locator('tgr-button').click();
    }

    const eventDetails = page.locator('[data-event-detail]');
    await expect(eventDetails).toHaveCount(3);

    const detailStyles = await eventDetails.evaluateAll((details) =>
      details.map((detail) => {
        const style = getComputedStyle(detail);
        return {
          whiteSpace: style.whiteSpace,
          overflowWrap: style.overflowWrap,
          textOverflow: style.textOverflow,
          clipped: detail.scrollWidth > detail.clientWidth || detail.scrollHeight > detail.clientHeight
        };
      })
    );

    expect(detailStyles).toEqual([
      { whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', textOverflow: 'clip', clipped: false },
      { whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', textOverflow: 'clip', clipped: false },
      { whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', textOverflow: 'clip', clipped: false }
    ]);
  });

  test('mantém a mesma hierarquia visual de captura nos três Event Inspectors', async ({
    page
  }) => {
    const panes = page.locator('.koba-compare__pane');

    for (let index = 0; index < 3; index += 1) {
      await panes.nth(index).locator('tgr-button').click();
    }

    await expect(page.locator('[aria-label="Contagem de eventos"]')).toHaveCount(3);
    await expect(page.locator('[data-event-content]')).toHaveCount(3);

    const visualContracts = await page.locator('[data-event-inspector]').evaluateAll((inspectors) => {
      const pick = (element: Element, properties: readonly string[]) => {
        const style = getComputedStyle(element);
        return Object.fromEntries(properties.map((property) => [property, style.getPropertyValue(property)]));
      };

      return inspectors.map((inspector) => {
        const title = inspector.querySelector('h3')!;
        const clear = inspector.querySelector('button')!;
        const content = inspector.querySelector('[data-event-content]')!;
        const counters = inspector.querySelector('[aria-label="Contagem de eventos"]')!;
        const counter = inspector.querySelector('[data-event-counter]')!;
        const count = counter.querySelector('span')!;
        const last = inspector.querySelector('[data-last-event]')!;
        const stream = inspector.querySelector('[aria-label^="Eventos recentes"]')!;
        const entry = inspector.querySelector('[data-event-entry]')!;
        const detail = inspector.querySelector('[data-event-detail]')!;

        return {
          title: pick(title, ['font-size', 'font-weight', 'letter-spacing', 'text-transform', 'color']),
          clear: pick(clear, ['min-height', 'padding-left', 'border-radius', 'font-size', 'font-weight']),
          content: pick(content, ['display', 'flex-direction', 'gap', 'margin-top']),
          counters: pick(counters, ['display', 'flex-wrap', 'gap']),
          counter: pick(counter, [
            'display',
            'gap',
            'padding',
            'border-width',
            'border-radius',
            'background-color',
            'font-size'
          ]),
          count: pick(count, ['padding', 'background-color', 'color', 'font-weight']),
          last: pick(last, ['font-size', 'color']),
          stream: pick(stream, ['display', 'flex-direction', 'gap', 'max-height', 'padding-top']),
          entry: pick(entry, [
            'display',
            'padding',
            'border-left-width',
            'border-radius',
            'background-color'
          ]),
          detail: pick(detail, ['margin-top', 'color', 'font-family', 'font-size', 'line-height'])
        };
      });
    });

    expect(visualContracts[1]).toEqual(visualContracts[0]);
    expect(visualContracts[2]).toEqual(visualContracts[0]);
  });

  test('não apresenta violações WCAG A/AA detectáveis pelo axe', async ({ page }) => {
    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();

    expect(results.violations, formatViolations(results.violations)).toEqual([]);
  });

  test('empilha os três runtimes no mobile sem overflow horizontal', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.reload();

    const boxes = await page.locator('.koba-compare__pane').evaluateAll((panes) =>
      panes.map((pane) => {
        const box = pane.getBoundingClientRect();
        return { top: box.top, width: box.width };
      })
    );

    expect(boxes).toHaveLength(3);
    expect(boxes[0].top).toBeLessThan(boxes[1].top);
    expect(boxes[1].top).toBeLessThan(boxes[2].top);
    boxes.forEach(({ width }) => expect(width).toBeLessThanOrEqual(350));

    const dimensions = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth
    }));
    expect(dimensions.scrollWidth).toBeLessThanOrEqual(dimensions.clientWidth);
  });
});
