import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  KOBA_ENVIRONMENT_STATE_EVENT,
  defaultEnvironmentState
} from '@koba/contract';
import {
  applyEnvironmentState,
  observeGridStages
} from '../environmentAdapter';

describe('environmentAdapter', () => {
  let initialLang: string;

  beforeEach(() => {
    initialLang = document.documentElement.lang;
    document.documentElement.lang = 'pt-BR';
    document.body.innerHTML =
      '<div class="koba-react-compare__stage"><button>Ação</button></div>';
  });

  afterEach(() => {
    document.body.innerHTML = '';
    document.documentElement.removeAttribute('data-brand');
    document.documentElement.removeAttribute('data-theme');
    document.documentElement.removeAttribute('data-koba-grid');
    document.documentElement.removeAttribute('data-koba-locale');
    document.documentElement.removeAttribute('data-koba-runtimes');
    document.documentElement.lang = initialLang;
  });

  it('aplica contratos atuais, compatibilidade legada e publica o estado', () => {
    const listener = vi.fn();
    window.addEventListener(KOBA_ENVIRONMENT_STATE_EVENT, listener);
    const state = {
      ...defaultEnvironmentState(),
      brand: 'clube-smiles' as const,
      theme: 'dark' as const,
      locale: 'es' as const,
      runtimes: ['wc', 'angular'] as const
    };

    applyEnvironmentState(state);
    window.removeEventListener(KOBA_ENVIRONMENT_STATE_EVENT, listener);

    expect(document.documentElement.dataset.brand).toBe('clube-smiles');
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(document.documentElement.dataset.kobaLocale).toBe('es');
    expect(document.documentElement.lang).toBe('pt-BR');
    expect(document.body.dataset.tgrBrand).toBe('clube-smiles');
    expect(document.body.dataset.tgrMode).toBe('dark');
    expect(document.documentElement.dataset.kobaRuntimes).toBe('wc,angular');
    expect(listener).toHaveBeenCalledOnce();
  });

  it('cria um overlay decorativo de exatamente doze colunas somente nos stages', () => {
    applyEnvironmentState({ ...defaultEnvironmentState(), grid: true });

    const overlay = document.querySelector<HTMLElement>('.koba-grid-overlay')!;
    expect(overlay.getAttribute('aria-hidden')).toBe('true');
    expect(overlay.children).toHaveLength(12);
    expect(document.body.querySelectorAll('.koba-grid-overlay')).toHaveLength(1);
  });

  it('observa stages montados depois do shell', async () => {
    applyEnvironmentState({ ...defaultEnvironmentState(), grid: true });
    const dispose = observeGridStages();
    const lateStage = document.createElement('div');
    lateStage.className = 'koba-angular-playground__stage';
    document.body.append(lateStage);
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(lateStage.querySelector('.koba-grid-overlay')?.children).toHaveLength(12);
    dispose();
  });

  it('projeta o grid decorativo no canvas do cenário', () => {
    const canvas = document.createElement('section');
    canvas.className = 'koba-scenario-canvas';
    document.body.append(canvas);

    applyEnvironmentState({ ...defaultEnvironmentState(), grid: true });

    const overlay = canvas.querySelector<HTMLElement>(
      ':scope > .koba-grid-overlay'
    )!;
    expect(overlay.children).toHaveLength(12);
    expect(overlay.getAttribute('aria-hidden')).toBe('true');
    expect(overlay.querySelector('button, [tabindex]')).toBeNull();
  });
});
