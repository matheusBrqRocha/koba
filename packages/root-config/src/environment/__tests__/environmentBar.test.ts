import {
  fireEvent,
  getByLabelText,
  getByRole
} from '@testing-library/dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  defaultEnvironmentState,
  type EnvironmentState
} from '@koba/contract';
import { mountEnvironmentBar } from '../environmentBar';
import { runtimeAvailability } from '../environmentLayout';

describe('environmentBar', () => {
  let state: EnvironmentState;

  beforeEach(() => {
    state = defaultEnvironmentState();
    document.body.innerHTML = '<div id="koba-environment-slot"></div>';
    vi.stubGlobal(
      'matchMedia',
      vi.fn().mockReturnValue({
        matches: true,
        media: '(min-width: 1440px)',
        addEventListener: vi.fn(),
        removeEventListener: vi.fn()
      })
    );
  });

  afterEach(() => {
    document.body.innerHTML = '';
    vi.unstubAllGlobals();
  });

  it('expõe controles nativos, fieldset e resumo do estado', () => {
    const mounted = mountEnvironmentBar({
      getState: () => state,
      getAvailability: () => runtimeAvailability(),
      onChange: (next) => {
        state = next;
      }
    });
    const root = document.getElementById('koba-environment')!;

    expect(getByRole(root, 'heading', { name: 'Ambiente de validação' })).toBeTruthy();
    expect(getByLabelText(root, 'Marca')).toBeTruthy();
    expect(getByLabelText(root, 'Locale do componente')).toBeTruthy();
    expect(
      Array.from(
        getByLabelText<HTMLSelectElement>(root, 'Locale do componente').options
      ).map((option) => [option.value, option.lang])
    ).toEqual([
      ['pt-BR', 'pt-BR'],
      ['en-US', 'en-US'],
      ['es', 'es']
    ]);
    expect(getByLabelText(root, 'Viewport')).toBeTruthy();
    expect(getByRole(root, 'group', { name: 'Runtimes na comparação' })).toBeTruthy();
    expect(root.querySelector('[role="status"]')?.textContent).toBe('');
    mounted.dispose();
  });

  it('aplica mudanças imediatamente e impede zero runtimes', () => {
    const onChange = vi.fn((next: EnvironmentState) => {
      state = next;
      mounted.refresh();
    });
    const mounted = mountEnvironmentBar({
      getState: () => state,
      getAvailability: () => runtimeAvailability(),
      onChange
    });
    const root = document.getElementById('koba-environment')!;
    fireEvent.change(getByLabelText(root, 'Marca'), {
      target: { value: 'smiles' }
    });
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ brand: 'smiles' }),
      expect.stringContaining('Smiles')
    );
    fireEvent.change(getByLabelText(root, 'Viewport'), {
      target: { value: 'mobile' }
    });
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ viewport: 'mobile' }),
      expect.stringContaining('Mobile')
    );
    const locale = getByLabelText<HTMLSelectElement>(
      root,
      'Locale do componente'
    );
    locale.focus();
    fireEvent.change(locale, { target: { value: 'es' } });
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ version: 3, locale: 'es' }),
      expect.stringContaining('es')
    );
    expect(document.activeElement).toBe(locale);

    const runtimeInputs = Array.from(
      root.querySelectorAll<HTMLInputElement>('input[name="runtime"]')
    );
    runtimeInputs.forEach((input, index) => {
      if (index < runtimeInputs.length - 1) {
        fireEvent.click(input);
      }
    });
    const last = runtimeInputs.at(-1)!;
    fireEvent.click(last);
    expect(state.runtimes).toEqual(['angular']);
    expect(last.checked).toBe(true);
    mounted.dispose();
  });

  it('desabilita runtime ausente e apresenta o motivo em texto', () => {
    const availability = runtimeAvailability({
      key: 'button',
      tag: 'tgr-button',
      name: 'Button',
      description: '',
      reactExport: 'TgrButton',
      props: [],
      events: [],
      slots: [],
      initialArgs: {},
      runtimes: {
        wc: { available: true, packageName: '@gol-smiles/tangerina-web-core', kind: 'custom-element', name: 'tgr-button' },
        react: { available: false, packageName: '@gol-smiles/tangerina-react', kind: 'named-export', name: 'TgrButton', reason: 'Wrapper ausente.' },
        angular: { available: true, packageName: '@gol-smiles/tangerina-angular', kind: 'directive', name: 'TgrButton' }
      }
    });
    const mounted = mountEnvironmentBar({
      getState: () => state,
      getAvailability: () => availability,
      onChange: () => {}
    });
    const react = getByLabelText<HTMLInputElement>(
      document.getElementById('koba-environment')!,
      /React/
    );
    expect(react.disabled).toBe(true);
    expect(react.closest('label')?.textContent).toContain('Wrapper ausente.');
    mounted.dispose();
  });

  it('não aceita deixar somente uma runtime indisponível selecionada', () => {
    state = { ...defaultEnvironmentState(), runtimes: ['wc', 'react'] };
    const availability = {
      ...runtimeAvailability(),
      react: { available: false, reason: 'Wrapper ausente.' }
    };
    const onChange = vi.fn((next: EnvironmentState) => {
      state = next;
    });
    const mounted = mountEnvironmentBar({
      getState: () => state,
      getAvailability: () => availability,
      onChange
    });
    const root = document.getElementById('koba-environment')!;
    fireEvent.click(getByLabelText(root, 'Web Component'));

    expect(onChange).not.toHaveBeenCalled();
    expect(state.runtimes).toEqual(['wc', 'react']);
    expect(getByLabelText<HTMLInputElement>(root, 'Web Component').checked).toBe(true);
    mounted.dispose();
  });

  it('mantém surfaces físicas estáveis e troca ownership no diálogo mobile', () => {
    vi.mocked(window.matchMedia).mockReturnValue({
      matches: false,
      media: '(min-width: 1440px)',
      addEventListener: vi.fn(),
      removeEventListener: vi.fn()
    } as unknown as MediaQueryList);
    const onSurfaceTransitionStart = vi.fn();
    const onSurfaceChange = vi.fn();
    const mounted = mountEnvironmentBar({
      getState: () => state,
      getAvailability: () => runtimeAvailability(),
      onChange: () => {},
      onSurfaceTransitionStart,
      onSurfaceChange
    });
    const root = document.getElementById('koba-environment')!;
    const dialog = root.querySelector<HTMLDialogElement>('dialog')!;
    const stripSurface = mounted.getAnnouncementSurface('strip');
    const dialogSurface = mounted.getAnnouncementSurface('dialog');
    dialog.showModal = vi.fn(() => dialog.setAttribute('open', ''));
    dialog.close = vi.fn(() => {
      dialog.removeAttribute('open');
      dialog.dispatchEvent(new Event('close'));
    });

    getByRole(root, 'button', { name: 'Configurar ambiente' }).click();
    expect(dialog.contains(dialogSurface.polite)).toBe(true);
    expect(dialog.contains(dialogSurface.assertive)).toBe(true);
    expect(dialog.contains(stripSurface.polite)).toBe(false);
    expect(onSurfaceTransitionStart).toHaveBeenCalledOnce();
    expect(onSurfaceChange).toHaveBeenLastCalledWith('dialog');
    getByRole(dialog, 'button', { name: 'Fechar configurações' }).click();
    expect(dialog.contains(dialogSurface.polite)).toBe(true);
    expect(root.querySelector('.koba-environment__inner')?.contains(stripSurface.polite)).toBe(true);
    expect(onSurfaceTransitionStart).toHaveBeenCalledTimes(2);
    expect(onSurfaceChange).toHaveBeenLastCalledWith('strip');

    getByRole(root, 'button', { name: 'Configurar ambiente' }).click();
    const cancel = new Event('cancel', { cancelable: true });
    dialog.dispatchEvent(cancel);
    expect(cancel.defaultPrevented).toBe(true);
    expect(dialog.open).toBe(false);
    expect(onSurfaceTransitionStart).toHaveBeenCalledTimes(4);
    expect(onSurfaceChange).toHaveBeenLastCalledWith('strip');
    mounted.dispose();
  });

  it('move o foco para um controle visível ao entrar no layout inline', () => {
    let onMediaChange: (() => void) | undefined;
    const media = {
      matches: false,
      media: '(min-width: 1440px)',
      addEventListener: vi.fn((_event, listener: () => void) => {
        onMediaChange = listener;
      }),
      removeEventListener: vi.fn()
    } as unknown as MediaQueryList;
    vi.mocked(window.matchMedia).mockReturnValue(media);
    const mounted = mountEnvironmentBar({
      getState: () => state,
      getAvailability: () => runtimeAvailability(),
      onChange: () => {}
    });
    const root = document.getElementById('koba-environment')!;
    const dialog = root.querySelector<HTMLDialogElement>('dialog')!;
    dialog.showModal = vi.fn(() => dialog.setAttribute('open', ''));
    dialog.close = vi.fn(() => {
      dialog.removeAttribute('open');
      dialog.dispatchEvent(new Event('close'));
    });
    getByRole(root, 'button', { name: 'Configurar ambiente' }).click();
    const close = getByRole(dialog, 'button', {
      name: 'Fechar configurações'
    });
    expect(document.activeElement).toBe(close);

    Object.defineProperty(media, 'matches', { value: true });
    onMediaChange?.();

    expect(document.activeElement).toBe(getByLabelText(root, 'Marca'));
    expect(root.querySelector('[data-environment-compact]')).toHaveProperty(
      'hidden',
      true
    );
    mounted.dispose();
  });

  it('informa se locale usa objeto, código ou somente lang', () => {
    const availability = {
      ...runtimeAvailability(),
      locale: {
        binding: 'date-fns-object' as const,
        componentSelected: true,
        message: 'A prop locale declarada requer objeto date-fns; o Koba envia esse valor aos boundaries disponíveis.'
      }
    };
    const mounted = mountEnvironmentBar({
      getState: () => state,
      getAvailability: () => availability,
      onChange: () => {}
    });
    const root = document.getElementById('koba-environment')!;
    expect(root.querySelector('[data-locale-support-badge]')?.textContent).toBe(
      'objeto'
    );
    expect(root.querySelector('[data-locale-support]')?.textContent).toContain(
      'objeto date-fns'
    );
    mounted.dispose();
  });

  it('não sugere aplicação de lang quando nenhuma rota de componente está aberta', () => {
    const mounted = mountEnvironmentBar({
      getState: () => state,
      getAvailability: () => runtimeAvailability(),
      onChange: () => {}
    });
    const root = document.getElementById('koba-environment')!;

    expect(root.querySelector('[data-locale-support-badge]')?.textContent).toBe(
      'sem componente'
    );
    expect(root.querySelector('[data-locale-support]')?.textContent).toContain(
      'Abra um componente'
    );
    mounted.dispose();
  });

  it('remove runtimes, mas mantém o viewport global editável durante um cenário', () => {
    state = {
      ...defaultEnvironmentState(),
      viewport: 'mobile',
      runtimes: ['wc']
    };
    const onChange = vi.fn((next: EnvironmentState) => {
      state = next;
      mounted.refresh();
    });
    const mounted = mountEnvironmentBar({
      getState: () => state,
      getAvailability: () => runtimeAvailability(),
      onChange
    });
    const root = document.getElementById('koba-environment')!;
    const runtimes = root.querySelector<HTMLElement>(
      '[data-environment-runtimes]'
    )!;
    const viewport = getByLabelText<HTMLSelectElement>(root, 'Viewport');

    mounted.setScenarioMode(true);

    expect(
      root.querySelector('[data-environment-form]')?.getAttribute(
        'data-scenario-mode'
      )
    ).toBe('true');
    expect(runtimes.hidden).toBe(true);
    expect(runtimes.inert).toBe(true);
    expect(viewport.disabled).toBe(false);
    expect(viewport.value).toBe('mobile');
    expect(root.querySelector('[data-environment-viewport-note]')).toBeNull();
    expect(root.querySelector('[data-environment-summary]')?.textContent).toContain(
      'Mobile'
    );
    expect(root.querySelector('[data-environment-summary]')?.textContent).not.toContain(
      '1 runtime'
    );
    fireEvent.change(getByLabelText(root, 'Marca'), {
      target: { value: 'smiles' }
    });
    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({ brand: 'smiles', viewport: 'mobile' }),
      'Ambiente do cenário atualizado: Smiles · pt-BR · Claro · Mobile · Grid desligado.'
    );
    expect(state.viewport).toBe('mobile');

    mounted.setScenarioMode(false);

    expect(
      root.querySelector('[data-environment-form]')?.getAttribute(
        'data-scenario-mode'
      )
    ).toBe('false');
    expect(runtimes.hidden).toBe(false);
    expect(runtimes.inert).toBe(false);
    expect(viewport.disabled).toBe(false);
    expect(viewport.value).toBe('mobile');
    expect(root.querySelector('[data-environment-summary]')?.textContent).toContain(
      'Mobile'
    );
    mounted.dispose();
  });

  it.each(['Web Component'])(
    'move o foco de %s antes de ocultar ou desabilitar o controle no modo cenário',
    (label) => {
      const mounted = mountEnvironmentBar({
        getState: () => state,
        getAvailability: () => runtimeAvailability(),
        onChange: () => {}
      });
      const root = document.getElementById('koba-environment')!;
      const control = getByLabelText<HTMLElement>(root, label);
      control.focus();

      mounted.setScenarioMode(true);

      expect(document.activeElement).toBe(
        getByLabelText(root, 'Locale do componente')
      );
      mounted.dispose();
    }
  );

  it('preserva o foco do viewport ao entrar no modo cenário', () => {
    const mounted = mountEnvironmentBar({
      getState: () => state,
      getAvailability: () => runtimeAvailability(),
      onChange: () => {}
    });
    const root = document.getElementById('koba-environment')!;
    const viewport = getByLabelText<HTMLSelectElement>(root, 'Viewport');
    viewport.focus();

    mounted.setScenarioMode(true);

    expect(document.activeElement).toBe(viewport);
    expect(viewport.disabled).toBe(false);
    mounted.dispose();
  });
});
