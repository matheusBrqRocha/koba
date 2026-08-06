import { fireEvent, getByLabelText, getByRole, queryByRole } from '@testing-library/dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { defaultEnvironmentState } from '@koba/contract';
import type { EnvironmentUiSnapshot } from '../../environment/environmentController';
import { runtimeAvailability } from '../../environment/environmentLayout';
import type {
  DsSourceIdentity,
  DsSourceSnapshot,
  DsSourceUiSnapshot
} from '../../status/dsSourceTypes';
import { mountValidationContextPresenter } from '../validationContextPresenter';

const sourceSnapshot = ({
  source: sourceOverrides = {},
  active: activeOverrides = {},
  ui: uiOverrides = {}
}: {
  source?: Partial<DsSourceSnapshot>;
  active?: Partial<DsSourceIdentity>;
  ui?: Partial<DsSourceUiSnapshot>;
} = {}): DsSourceUiSnapshot => {
  const active: DsSourceIdentity = {
    kind: 'local',
    id: 'local',
    label: 'Checkout local',
    branch: 'feat/context',
    commit: 'a1b2c3d4e5',
    dirty: false,
    buildFresh: true,
    fingerprint: 'sha256:1234567890abcdef',
    packages: [
      {
        name: '@gol-smiles/tangerina-web-core',
        version: '1.2.3',
        source: 'local',
        integrity: 'sha512-package-integrity'
      }
    ],
    ...activeOverrides
  };
  const source: DsSourceSnapshot = {
    schemaVersion: 1,
    mode: 'dev',
    revision: 3,
    phase: 'ready',
    active,
    candidates: [
      {
        kind: 'local',
        id: 'local',
        label: 'Checkout local',
        availability: 'selectable',
        diagnostics: []
      },
      {
        kind: 'published',
        id: 'alpha',
        label: 'Alpha integrada',
        availability: 'selectable',
        diagnostics: []
      }
    ],
    ...sourceOverrides
  };
  return {
    source,
    selectedCandidateId: source.active.id,
    busy: false,
    canApply: false,
    canRetry: false,
    ...uiOverrides
  };
};

const environmentSnapshot = (
  overrides: Partial<EnvironmentUiSnapshot> = {}
): EnvironmentUiSnapshot => ({
  state: defaultEnvironmentState(),
  availability: runtimeAvailability(),
  scenarioMode: false,
  ...overrides
});

const mount = ({
  source = sourceSnapshot(),
  environment = environmentSnapshot()
}: {
  source?: DsSourceUiSnapshot;
  environment?: EnvironmentUiSnapshot;
} = {}) => {
  const callbacks = {
    onSelectSource: vi.fn(),
    onApplySource: vi.fn(),
    onRetrySource: vi.fn(),
    onCommitEnvironment: vi.fn(),
    onEnvironmentValidationFailure: vi.fn()
  };
  const mounted = mountValidationContextPresenter({
    source,
    environment,
    ...callbacks
  });
  return { mounted, ...callbacks };
};

describe('mountValidationContextPresenter', () => {
  beforeEach(() => {
    document.body.innerHTML = `
      <header class="koba-header"></header>
      <div id="koba-ds-source-slot"></div>
      <div id="koba-environment-slot"><p>legado</p></div>
      <div id="koba-context-slot"></div>
      <div id="koba-router-slot"><main id="koba-main-content"><h1>Cenário</h1></main></div>`;
  });

  it('mostra somente a origem breve e um link explícito na superfície de validação', () => {
    const { mounted } = mount();
    const summary = document.getElementById('koba-validation-context')!;

    expect(summary.textContent).toContain('Origem ativa:');
    expect(summary.textContent).toContain('Checkout local');
    expect(summary.textContent).not.toContain('GOL');
    expect(summary.textContent).not.toContain('pt-BR');
    expect(summary.textContent).not.toContain('sha256');
    const link = getByRole<HTMLAnchorElement>(summary, 'link', {
      name: 'Ambiente e origem'
    });
    expect(link.getAttribute('href')).toBe('/context');
    expect(link.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
    mounted.dispose();
  });

  it('organiza /context como página com retorno, h1 e três seções', () => {
    const { mounted } = mount();
    const page = document.getElementById('koba-context-main')!;

    expect(page.tagName).toBe('MAIN');
    expect(page.hasAttribute('hidden')).toBe(true);
    expect(getByRole(page, 'link', { name: 'Voltar para a validação', hidden: true })).toBeTruthy();
    expect(getByRole(page, 'heading', { level: 1, name: 'Configurações de validação', hidden: true })).toBeTruthy();
    for (const heading of [
      'Origem do Design System',
      'Ambiente do componente',
      'Runtimes da comparação'
    ]) {
      expect(getByRole(page, 'heading', { level: 2, name: heading, hidden: true })).toBeTruthy();
    }
    mounted.dispose();
  });

  it('aplica alterações de ambiente imediatamente e mantém pelo menos uma runtime', () => {
    const { mounted, onCommitEnvironment, onEnvironmentValidationFailure } = mount();
    const page = document.getElementById('koba-context-main')!;
    const brand = getByLabelText<HTMLSelectElement>(page, 'Marca');
    fireEvent.change(brand, { target: { value: 'smiles' } });

    expect(onCommitEnvironment).toHaveBeenCalledWith(
      expect.objectContaining({ brand: 'smiles' }),
      expect.stringContaining('Ambiente atualizado')
    );

    page
      .querySelectorAll<HTMLInputElement>('input[name="runtime"]:checked')
      .forEach((input) => fireEvent.click(input));
    expect(onEnvironmentValidationFailure).toHaveBeenCalledWith(
      'Mantenha pelo menos uma runtime disponível como participante.'
    );
    expect(page.querySelector('[data-context-runtime-error]')?.textContent).toBe(
      'Mantenha pelo menos uma runtime disponível como participante.'
    );
    expect(
      page.querySelector('[data-context-runtime-error]')?.hasAttribute('role')
    ).toBe(false);
    expect(
      page
        .querySelector('[data-context-runtime-controls]')
        ?.getAttribute('aria-describedby')
    ).toBe('koba-context-runtime-error');
    mounted.dispose();
  });

  it('explica runtime local no cenário sem duplicar os controles globais', () => {
    const { mounted } = mount({
      environment: environmentSnapshot({ scenarioMode: true })
    });
    const page = document.getElementById('koba-context-main')!;

    expect(page.querySelector('[data-context-runtime-controls]')?.hasAttribute('hidden')).toBe(true);
    expect(page.querySelector('[data-context-scenario-runtime]')?.textContent).toContain(
      'runtime é escolhida na própria tela do cenário'
    );
    mounted.dispose();
  });

  it('mantém seleção e aplicação de origem explícitas em Dev', () => {
    const { mounted, onSelectSource, onApplySource } = mount({
      source: sourceSnapshot({ ui: { selectedCandidateId: 'alpha', canApply: true } })
    });
    const page = document.getElementById('koba-context-main')!;
    const source = getByLabelText<HTMLSelectElement>(page, 'Usar origem');

    fireEvent.change(source, { target: { value: 'local' } });
    expect(onSelectSource).toHaveBeenCalledWith('local');
    fireEvent.click(
      getByRole(page, 'button', {
        name: 'Aplicar origem e recarregar Koba',
        hidden: true
      })
    );
    expect(onApplySource).toHaveBeenCalledTimes(1);
    mounted.dispose();
  });

  it('não renderiza controles de mutação de origem no build entregue para QA', () => {
    const { mounted } = mount({
      source: sourceSnapshot({ source: { mode: 'build-readonly' } })
    });
    const page = document.getElementById('koba-context-main')!;

    expect(queryByRole(page, 'combobox', { name: 'Usar origem', hidden: true })).toBeNull();
    expect(
      queryByRole(page, 'button', {
        name: 'Aplicar origem e recarregar Koba',
        hidden: true
      })
    ).toBeNull();
    expect(page.textContent).toContain('Checkout local');
    expect(page.textContent).toContain('Proveniência e pacotes');
    mounted.dispose();
  });

  it('resume dirty e promove stale/failure para revisão sem diagnóstico excessivo', () => {
    const { mounted } = mount({
      source: sourceSnapshot({ active: { dirty: true } })
    });
    const summary = document.getElementById('koba-validation-context')!;
    expect(summary.textContent).toContain('alterações locais');
    expect(summary.textContent).not.toContain('Origem pronta para validação');

    mounted.renderSource(sourceSnapshot({ active: { buildFresh: false } }));
    expect(summary.textContent).toContain('build defasado');
    expect(getByRole(summary, 'link', { name: 'Revisar origem' })).toBeTruthy();

    mounted.renderSource(
      sourceSnapshot({
        source: {
          phase: 'failed',
          lastFailure: {
            code: 'FAILED',
            stage: 'validate',
            message: 'Falha ao validar a origem.',
            previousSourcePreserved: true,
            retryable: true,
            candidateId: 'alpha',
            diagnostics: ['Pacote incompatível.']
          }
        },
        ui: { canRetry: true }
      })
    );
    expect(summary.textContent).toContain('atenção necessária');
    expect(summary.textContent).not.toContain('Pacote incompatível');
    mounted.dispose();
  });

  it('mantém superfícies live separadas e estáveis para resumo e página', () => {
    const { mounted } = mount();
    const summary = mounted.getAnnouncementSurface('strip')!;
    const page = mounted.getAnnouncementSurface('dialog')!;

    expect(summary).not.toBe(page);
    expect(summary.polite.getAttribute('role')).toBe('status');
    expect(summary.assertive.getAttribute('role')).toBe('alert');
    expect(page.polite.getAttribute('role')).toBe('status');
    expect(page.assertive.getAttribute('role')).toBe('alert');
    mounted.dispose();
  });

  it('preserva e recupera o foco durante uma nova tentativa de origem', () => {
    const failed = sourceSnapshot({
      source: {
        phase: 'failed',
        lastFailure: {
          code: 'FAILED',
          stage: 'validate',
          message: 'Falha ao validar a origem.',
          previousSourcePreserved: true,
          retryable: true,
          candidateId: 'alpha',
          diagnostics: ['Pacote incompatível.']
        }
      },
      ui: { canRetry: true }
    });
    const { mounted, onRetrySource } = mount({ source: failed });
    const page = document.getElementById('koba-context-main')!;
    page.removeAttribute('hidden');
    page.removeAttribute('inert');
    const retry = getByRole<HTMLButtonElement>(page, 'button', {
      name: 'Tentar novamente'
    });
    retry.focus();
    fireEvent.click(retry);
    expect(onRetrySource).toHaveBeenCalledTimes(1);

    mounted.renderSource(
      sourceSnapshot({ ui: { busy: true, canRetry: false } })
    );
    expect(retry.hidden).toBe(false);
    expect(retry.disabled).toBe(true);
    mounted.handleAnnouncement(
      {
        eventId: 'retry-progress',
        correlationId: 'retry',
        producer: 'source',
        sequence: 1,
        kind: 'progress',
        priority: 'polite',
        message: 'Tentando novamente.'
      },
      'dialog'
    );
    expect(document.activeElement).toBe(
      page.querySelector('[data-context-page-source-notice]')
    );

    mounted.renderSource(failed);
    mounted.handleAnnouncement(
      {
        eventId: 'retry-failure',
        correlationId: 'retry',
        producer: 'source',
        sequence: 2,
        kind: 'failure',
        priority: 'assertive',
        message: 'Falha ao validar a origem.'
      },
      'dialog'
    );
    expect(document.activeElement).toBe(retry);
    mounted.dispose();
  });
});
