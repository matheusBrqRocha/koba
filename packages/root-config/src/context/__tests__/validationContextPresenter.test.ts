import {
  fireEvent,
  getByLabelText,
  getByRole,
  queryByRole
} from '@testing-library/dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { defaultEnvironmentState } from '@koba/contract';
import { runtimeAvailability } from '../../environment/environmentLayout';
import type { EnvironmentUiSnapshot } from '../../environment/environmentController';
import type {
  DsSourceSnapshot,
  DsSourceUiSnapshot
} from '../../status/dsSourceTypes';
import { mountValidationContextPresenter } from '../validationContextPresenter';

const sourceSnapshot = (
  overrides: Partial<DsSourceSnapshot> = {},
  uiOverrides: Partial<DsSourceUiSnapshot> = {}
): DsSourceUiSnapshot => {
  const source: DsSourceSnapshot = {
    schemaVersion: 1,
    mode: 'dev',
    revision: 3,
    phase: 'ready',
    active: {
      kind: 'local',
      id: 'local',
      label: 'Checkout local',
      branch: 'feat/context',
      commit: 'a1b2c3d4e5',
      dirty: false,
      buildFresh: true,
      fingerprint:
        'sha256:1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef',
      packages: [
        {
          name: '@gol-smiles/tangerina-web-core',
          version: '1.2.3',
          source: 'local',
          integrity: 'sha512-package-integrity'
        }
      ]
    },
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
    ...overrides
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
  scenarioMode: true,
  ...overrides
});

const mount = ({
  source = sourceSnapshot(),
  environment = environmentSnapshot()
}: {
  source?: DsSourceUiSnapshot;
  environment?: EnvironmentUiSnapshot;
} = {}) => {
  const onSelectSource = vi.fn();
  const onApplySource = vi.fn();
  const onRetrySource = vi.fn();
  const onCommitEnvironment = vi.fn();
  const onSurfaceTransitionStart = vi.fn();
  const onSurfaceChange = vi.fn();
  const mounted = mountValidationContextPresenter({
    source,
    environment,
    onSelectSource,
    onApplySource,
    onRetrySource,
    onCommitEnvironment,
    onSurfaceTransitionStart,
    onSurfaceChange
  });
  return {
    mounted,
    onSelectSource,
    onApplySource,
    onRetrySource,
    onCommitEnvironment,
    onSurfaceTransitionStart,
    onSurfaceChange
  };
};

describe('mountValidationContextPresenter', () => {
  beforeEach(() => {
    document.body.innerHTML = `
      <a class="koba-skip-link" href="#koba-main-content">Pular</a>
      <header class="koba-header"></header>
      <div id="koba-ds-source-slot"></div>
      <div id="koba-environment-slot"><p>legado</p></div>
      <main id="koba-main-content"><h1>Cenário</h1></main>`;
  });

  it('monta uma única região antes do main com dois grupos e um opener', () => {
    const { mounted } = mount();
    const root = getByRole(document.body, 'region', {
      name: 'Contexto de validação'
    });

    expect(getByRole(root, 'group', { name: 'Ambiente' })).toBeTruthy();
    expect(
      getByRole(root, 'group', { name: 'Origem do Design System' })
    ).toBeTruthy();
    expect(
      getByRole(root, 'button', { name: 'Configurar contexto' })
    ).toBeTruthy();
    expect(root.compareDocumentPosition(document.querySelector('main')!)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING
    );
    expect(document.getElementById('koba-environment-slot')?.children).toHaveLength(0);
    mounted.dispose();
  });

  it('mantém quatro live nodes físicos estáveis e troca strip/dialog sem reparenting', () => {
    const { mounted } = mount();
    const root = document.getElementById('koba-validation-context')!;
    const stripSurface = mounted.getAnnouncementSurface('strip')!;
    const dialogSurface = mounted.getAnnouncementSurface('dialog')!;
    const nodes = [
      stripSurface.polite,
      stripSurface.assertive,
      dialogSurface.polite,
      dialogSurface.assertive
    ];

    expect(new Set(nodes).size).toBe(4);
    expect(stripSurface.polite.getAttribute('role')).toBe('status');
    expect(stripSurface.assertive.getAttribute('role')).toBe('alert');
    expect(root.querySelector('dialog')?.contains(dialogSurface.polite)).toBe(true);

    mounted.renderSource(sourceSnapshot({ active: {
      ...sourceSnapshot().source.active,
      dirty: true
    } }));
    mounted.renderEnvironment(
      environmentSnapshot({
        state: { ...defaultEnvironmentState(), brand: 'smiles' }
      })
    );

    expect(mounted.getAnnouncementSurface('strip')).toEqual(stripSurface);
    expect(mounted.getAnnouncementSurface('dialog')).toEqual(dialogSurface);
    expect(nodes.every((node) => node.isConnected)).toBe(true);
    mounted.dispose();
  });

  it('abre dialog modal, foca h2 e restaura opener por close e cancel', () => {
    const { mounted, onSurfaceTransitionStart, onSurfaceChange } = mount();
    const root = document.getElementById('koba-validation-context')!;
    const opener = getByRole<HTMLButtonElement>(root, 'button', {
      name: 'Configurar contexto'
    });
    const dialog = getByRole<HTMLDialogElement>(root, 'dialog', {
      hidden: true
    });
    dialog.showModal = vi.fn(() => dialog.setAttribute('open', ''));
    dialog.close = vi.fn(() => {
      dialog.removeAttribute('open');
      dialog.dispatchEvent(new Event('close'));
    });

    opener.click();

    const heading = getByRole(dialog, 'heading', {
      level: 2,
      name: 'Configurar contexto'
    });
    expect(dialog.showModal).toHaveBeenCalledOnce();
    expect(heading.getAttribute('tabindex')).toBe('-1');
    expect(document.activeElement).toBe(heading);
    expect(onSurfaceTransitionStart).toHaveBeenCalledBefore(
      dialog.showModal as ReturnType<typeof vi.fn>
    );
    expect(onSurfaceChange).toHaveBeenLastCalledWith('dialog');

    getByRole(dialog, 'button', { name: 'Fechar configurações' }).click();
    expect(onSurfaceTransitionStart).toHaveBeenCalledTimes(2);
    expect(document.activeElement).toBe(opener);
    expect(onSurfaceChange).toHaveBeenLastCalledWith('strip');

    opener.click();
    const cancel = new Event('cancel', { cancelable: true });
    dialog.dispatchEvent(cancel);
    expect(cancel.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(opener);
    mounted.dispose();
  });

  it('mantém fingerprint integral acessível fora do fragmento visual ocultável', () => {
    const { mounted } = mount();
    const root = document.getElementById('koba-validation-context')!;
    const sourceGroup = getByRole(root, 'group', {
      name: 'Origem do Design System'
    });
    const fullFingerprint = sourceGroup.querySelector<HTMLElement>(
      '[data-context-full-fingerprint]'
    )!;

    expect(fullFingerprint.textContent).toContain('sha256:1234567890abcdef');
    expect(fullFingerprint.closest('.koba-context__fingerprint-visual')).toBeNull();
    mounted.dispose();
  });

  it('mostra integridade selecionável de cada pacote e fallback explícito', () => {
    const withoutIntegrity = sourceSnapshot({
      active: {
        ...sourceSnapshot().source.active,
        packages: [
          {
            name: '@gol-smiles/tangerina-token',
            version: '4.5.6',
            source: 'registry'
          }
        ]
      }
    });
    const { mounted } = mount();
    const root = document.getElementById('koba-validation-context')!;
    const list = root.querySelector('[data-context-packages-list]')!;

    expect(list.textContent).toContain('sha512-package-integrity');
    expect(list.querySelector('.koba-context__selectable')).toBeTruthy();

    mounted.renderSource(withoutIntegrity);
    expect(list.textContent).toContain('Integridade indisponível');
    mounted.dispose();
  });

  it('preserva dialog, opener, foco e estado aberto em refresh in-place', () => {
    const { mounted } = mount();
    const root = document.getElementById('koba-validation-context')!;
    const opener = getByRole<HTMLButtonElement>(root, 'button', {
      name: 'Configurar contexto'
    });
    const dialog = root.querySelector<HTMLDialogElement>('dialog')!;
    dialog.showModal = vi.fn(() => dialog.setAttribute('open', ''));
    opener.click();
    const brand = getByLabelText<HTMLSelectElement>(dialog, 'Marca');
    brand.focus();

    mounted.renderEnvironment(
      environmentSnapshot({
        state: { ...defaultEnvironmentState(), brand: 'smiles' }
      })
    );
    mounted.renderSource(
      sourceSnapshot({
        active: { ...sourceSnapshot().source.active, label: 'Checkout atualizado' }
      })
    );

    expect(root.querySelector('dialog')).toBe(dialog);
    expect(
      getByRole<HTMLButtonElement>(root, 'button', {
        name: 'Configurar contexto'
      })
    ).toBe(opener);
    expect(dialog.open).toBe(true);
    expect(document.activeElement).toBe(brand);
    expect(brand.value).toBe('smiles');
    mounted.dispose();
  });

  it('conclui ambiente em abrir→alterar e source Dev em abrir→selecionar→aplicar', () => {
    const {
      mounted,
      onCommitEnvironment,
      onSelectSource,
      onApplySource
    } = mount();
    const root = document.getElementById('koba-validation-context')!;
    const dialog = root.querySelector<HTMLDialogElement>('dialog')!;
    dialog.showModal = vi.fn(() => dialog.setAttribute('open', ''));
    getByRole(root, 'button', { name: 'Configurar contexto' }).click();

    fireEvent.change(getByLabelText(dialog, 'Marca'), {
      target: { value: 'smiles' }
    });
    expect(onCommitEnvironment).toHaveBeenCalledWith(
      expect.objectContaining({ brand: 'smiles' }),
      expect.stringContaining('Smiles')
    );

    fireEvent.change(getByLabelText(dialog, 'Usar origem'), {
      target: { value: 'alpha' }
    });
    expect(onSelectSource).toHaveBeenCalledWith('alpha');
    mounted.renderSource(
      sourceSnapshot({}, { selectedCandidateId: 'alpha', canApply: true })
    );
    getByRole(dialog, 'button', {
      name: 'Aplicar origem e recarregar Koba'
    }).click();
    expect(onApplySource).toHaveBeenCalledOnce();
    mounted.dispose();
  });

  it('mantém source read-only em QA e fingerprint integral selecionável', () => {
    const published = sourceSnapshot({
      mode: 'build-readonly',
      active: {
        ...sourceSnapshot().source.active,
        kind: 'published',
        label: 'Alpha integrada',
        fingerprint:
          'sha256:abcdefabcdefabcdefabcdefabcdefabcdefabcdefabcdefabcdefabcdefabcd'
      },
      candidates: []
    });
    const { mounted } = mount({ source: published });
    const root = document.getElementById('koba-validation-context')!;
    const dialog = root.querySelector<HTMLDialogElement>('dialog')!;
    dialog.showModal = vi.fn(() => dialog.setAttribute('open', ''));
    getByRole(root, 'button', { name: 'Configurar contexto' }).click();

    expect(queryByRole(dialog, 'combobox', { name: 'Usar origem' })).toBeNull();
    expect(
      queryByRole(dialog, 'button', {
        name: 'Aplicar origem e recarregar Koba'
      })
    ).toBeNull();
    const fingerprint = dialog.querySelector<HTMLElement>(
      '[data-context-full-fingerprint]'
    )!;
    expect(fingerprint.textContent).toBe(published.source.active.fingerprint);
    expect(fingerprint.classList).toContain('koba-context__selectable');
    mounted.dispose();
  });

  it('promove stale/failure fora do dialog e expõe retry somente quando acionável', () => {
    const failure = {
      code: 'VALIDATION_FAILED',
      stage: 'validate' as const,
      message: 'O profile não passou na validação.',
      previousSourcePreserved: true,
      retryable: true,
      candidateId: 'alpha',
      diagnostics: ['docs.json ausente']
    };
    const failedSource = sourceSnapshot(
      { phase: 'failed', lastFailure: failure },
      { retryCandidateId: 'alpha', canRetry: true }
    );
    const { mounted, onRetrySource } = mount({ source: failedSource });
    const root = document.getElementById('koba-validation-context')!;
    const dialog = root.querySelector('dialog')!;
    const notice = root.querySelector<HTMLElement>('[data-context-source-notice]')!;
    const retry = getByRole<HTMLButtonElement>(root, 'button', {
      name: 'Tentar novamente'
    });

    expect(dialog.contains(notice)).toBe(false);
    expect(notice.textContent).toContain('O profile não passou na validação.');
    expect(notice.getAttribute('role')).toBeNull();
    expect(retry.getAttribute('aria-describedby')).toContain(
      'koba-context-source-recovery'
    );
    retry.focus();
    retry.click();
    expect(onRetrySource).toHaveBeenCalledOnce();
    mounted.handleAnnouncement(
      {
        eventId: 'environment-between-retry',
        correlationId: 'environment-operation',
        producer: 'environment',
        sequence: 1,
        kind: 'confirmation',
        priority: 'polite',
        message: 'Ambiente confirmado.'
      },
      'strip'
    );
    expect(document.activeElement).toBe(retry);

    const progress = sourceSnapshot(
      {
        phase: 'validating',
        operation: {
          id: 'source-retry',
          phase: 'validating',
          message: 'Validando origem…',
          candidateId: 'alpha'
        }
      },
      { busy: true, canRetry: false }
    );
    mounted.renderSource(progress);
    mounted.handleAnnouncement(
      {
        eventId: 'source-retry-progress',
        correlationId: 'source-retry',
        producer: 'source',
        sequence: 1,
        kind: 'progress',
        priority: 'polite',
        message: 'Validando origem…'
      },
      'strip'
    );
    expect(document.activeElement).toBe(
      mounted.getAnnouncementSurface('strip')?.polite
    );
    const configure = getByRole<HTMLButtonElement>(root, 'button', {
      name: 'Configurar contexto'
    });
    configure.focus();
    mounted.handleAnnouncement(
      {
        eventId: 'source-retry-progress-2',
        correlationId: 'source-retry',
        producer: 'source',
        sequence: 2,
        kind: 'progress',
        priority: 'polite',
        message: 'Ainda validando origem…'
      },
      'strip'
    );
    expect(document.activeElement).toBe(configure);

    mounted.renderSource(
      sourceSnapshot({
        active: { ...sourceSnapshot().source.active, buildFresh: false }
      })
    );
    expect(queryByRole(root, 'button', { name: 'Tentar novamente' })).toBeNull();
    expect(notice.textContent).toContain('Build local defasado.');
    mounted.dispose();
  });

  it('mantém texto acessível integral para label longa e fingerprint abreviado', () => {
    const longLabel = 'Origem '.repeat(20).trim();
    const source = sourceSnapshot({
      active: { ...sourceSnapshot().source.active, label: longLabel }
    });
    const { mounted } = mount({ source });
    const sourceGroup = getByRole(document.body, 'group', {
      name: 'Origem do Design System'
    });

    expect(sourceGroup.textContent).toContain(longLabel);
    expect(sourceGroup.querySelector('[data-context-visible-source]')?.getAttribute('aria-hidden')).toBe('true');
    expect(sourceGroup.querySelector('[data-context-full-source]')?.textContent).toBe(longLabel);
    expect(sourceGroup.querySelector('[data-context-visible-fingerprint]')?.getAttribute('aria-hidden')).toBe('true');
    expect(sourceGroup.querySelector('[data-context-full-fingerprint]')?.textContent).toBe(source.source.active.fingerprint);
    mounted.dispose();
  });
});
