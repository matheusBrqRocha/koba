import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mountDsStatusBanner } from '../dsStatusBanner';
import type { DsStatusReport } from '../types';

const BANNER_ID = 'koba-ds-status';

const buildReport = (overrides: Partial<DsStatusReport> = {}): DsStatusReport => ({
  branch: 'feat/tgr-loading',
  buildFresh: true,
  available: true,
  errors: [],
  warnings: [],
  infos: [],
  ...overrides
});

const mockFetch = (report: DsStatusReport | null, ok = true): void => {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue({
      ok,
      json: () => Promise.resolve(report)
    })
  );
};

const queryBanner = (): HTMLElement | null => document.getElementById(BANNER_ID);

describe('mountDsStatusBanner', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('renderiza faixa "ok" quando build sincronizado sem divergências', async () => {
    mockFetch(buildReport());

    await mountDsStatusBanner();

    const banner = queryBanner();
    expect(banner).not.toBeNull();
    expect(banner?.className).toContain('koba-ds-status--ok');
    expect(banner?.textContent).toContain('feat/tgr-loading');
    expect(banner?.textContent).toContain('build atualizado');
  });

  it('mantém o skip link como primeiro controle mesmo após montar a faixa', async () => {
    document.body.innerHTML = `
      <a class="koba-skip-link" href="#koba-main-content">Pular para o conteúdo</a>
      <header></header>`;
    mockFetch(buildReport({ infos: ['4 componentes disponíveis'] }));

    await mountDsStatusBanner();

    expect(document.body.firstElementChild?.classList.contains('koba-skip-link')).toBe(true);
    expect(document.querySelector('.koba-skip-link')?.nextElementSibling).toBe(queryBanner());
  });

  it('renderiza severidade "error" e lista as divergências', async () => {
    mockFetch(
      buildReport({
        errors: ['Catalogo referencia <tgr-button> que a branch nao builda']
      })
    );

    await mountDsStatusBanner();

    const banner = queryBanner();
    expect(banner?.className).toContain('koba-ds-status--error');
    expect(banner?.querySelector('.koba-ds-status__item--error')?.textContent).toContain(
      'tgr-button'
    );
  });

  it('marca "warning" quando build defasado', async () => {
    mockFetch(buildReport({ buildFresh: false, warnings: ['src mais novo que dist'] }));

    await mountDsStatusBanner();

    expect(queryBanner()?.className).toContain('koba-ds-status--warning');
  });

  it('expande e recolhe os detalhes ao clicar no resumo', async () => {
    mockFetch(buildReport({ warnings: ['prop fantasma'] }));

    await mountDsStatusBanner();

    const banner = queryBanner();
    const summary = banner?.querySelector<HTMLButtonElement>('.koba-ds-status__summary');

    summary?.click();
    expect(banner?.className).toContain('koba-ds-status--open');
    expect(summary?.getAttribute('aria-expanded')).toBe('true');

    summary?.click();
    expect(banner?.className).not.toContain('koba-ds-status--open');
  });

  it('não renderiza faixa quando o relatório está ausente (fetch falha)', async () => {
    mockFetch(null, false);

    await mountDsStatusBanner();

    expect(queryBanner()).toBeNull();
  });
});
