import { fireEvent, getByLabelText, getByRole, queryByRole } from '@testing-library/dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  dsSourceBarInternals,
  mountDsSourceBar
} from '../dsSourceBar';
import type {
  ActivateDsSourceResult,
  DsSourceClient,
  DsSourceSnapshot
} from '../dsSourceTypes';

const localSnapshot = (overrides: Partial<DsSourceSnapshot> = {}): DsSourceSnapshot => ({
  schemaVersion: 1,
  mode: 'dev',
  revision: 3,
  phase: 'ready',
  active: {
    kind: 'local',
    id: 'local',
    label: 'Checkout local',
    branch: 'feat/tgr-button',
    commit: 'a1b2c3d4e5',
    dirty: true,
    buildFresh: true,
    packages: [
      {
        name: '@gol-smiles/tangerina-web-core',
        version: '0.1.0-alpha.4',
        source: 'local'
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
      id: 'alpha-integrada',
      label: 'Alpha integrada',
      availability: 'selectable',
      diagnostics: []
    }
  ],
  ...overrides
});

const publishedSnapshot = (): DsSourceSnapshot => ({
  ...localSnapshot(),
  revision: 4,
  active: {
    kind: 'published',
    id: 'alpha-integrada',
    label: 'Alpha integrada',
    fingerprint: 'sha256:1234567890abcdef',
    packages: [
      {
        name: '@gol-smiles/tangerina-web-core',
        version: '0.1.0-alpha.4',
        source: 'registry',
        integrity: 'sha512-example'
      }
    ]
  }
});

const storage = () => {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key)
  };
};

const createClient = (
  activateResult: ActivateDsSourceResult,
  progress?: DsSourceSnapshot
): DsSourceClient => ({
  inspect: vi.fn().mockResolvedValue(localSnapshot()),
  activate: vi.fn().mockImplementation(async (_command, onProgress) => {
    if (progress) {
      onProgress(progress);
    }
    return activateResult;
  })
});

describe('mountDsSourceBar', () => {
  beforeEach(() => {
    document.body.innerHTML = `
      <a class="koba-skip-link" href="#koba-main-content">Pular para o conteúdo</a>
      <header class="koba-header"></header>
      <main id="koba-main-content"></main>
    `;
  });

  it('insere a barra depois do header e separa origem ativa da seleção pendente', async () => {
    const client = createClient({
      ok: true,
      changed: false,
      snapshot: localSnapshot()
    });

    await mountDsSourceBar({ client, storage: storage() });

    const bar = document.getElementById('koba-ds-source')!;
    expect(document.querySelector('.koba-header')?.nextElementSibling).toBe(bar);
    expect(document.body.firstElementChild?.className).toBe('koba-skip-link');
    expect(bar.getAttribute('aria-live')).toBeNull();

    const select = getByLabelText<HTMLSelectElement>(bar, 'Usar origem');
    const apply = getByRole<HTMLButtonElement>(bar, 'button', {
      name: 'Aplicar origem e recarregar Koba'
    });

    expect(apply.disabled).toBe(true);
    fireEvent.change(select, { target: { value: 'alpha-integrada' } });

    expect(client.activate).not.toHaveBeenCalled();
    expect(apply.disabled).toBe(false);
    expect(bar.textContent).toContain('Seleção pendente: Alpha integrada');
    expect(bar.textContent).toContain('A origem ativa continua Checkout local');
  });

  it('usa o slot estável da origem quando o shell o oferece', async () => {
    document.querySelector('.koba-header')?.insertAdjacentHTML(
      'afterend',
      '<div id="koba-ds-source-slot"></div>'
    );
    await mountDsSourceBar({
      client: createClient({
        ok: true,
        changed: false,
        snapshot: localSnapshot()
      }),
      storage: storage()
    });

    expect(
      document.querySelector('#koba-ds-source-slot > #koba-ds-source')
    ).not.toBeNull();
  });

  it('exibe quantidade e cobertura do manifesto nos detalhes sem criar novo anúncio', async () => {
    const client = createClient({
      ok: true,
      changed: false,
      snapshot: localSnapshot()
    });

    await mountDsSourceBar({
      client,
      storage: storage(),
      manifestSummary: {
        componentCount: 4,
        ready: 3,
        partial: 1,
        unavailable: 0,
        runtimes: {
          wc: { available: 4, missing: 0 },
          react: { available: 3, missing: 1 },
          angular: { available: 4, missing: 0 }
        }
      }
    });

    const bar = document.getElementById('koba-ds-source')!;
    fireEvent.click(
      getByRole<HTMLButtonElement>(bar, 'button', { name: 'Ver detalhes' })
    );

    expect(bar.textContent).toContain('Componentes4');
    expect(bar.textContent).toContain('WC 4/4 · React 3/4 · Angular 4/4');
    expect(bar.querySelector('[role="status"]')?.textContent).toBe('');
  });

  it('preserva os controles durante progresso e recarrega somente após sucesso', async () => {
    const progress = localSnapshot({
      phase: 'validating',
      operation: {
        id: 'operation-1',
        phase: 'validating',
        message: 'Validando a geração candidata…',
        candidateId: 'alpha-integrada'
      }
    });
    const client = createClient(
      { ok: true, changed: true, snapshot: publishedSnapshot() },
      progress
    );
    const reload = vi.fn();
    const session = storage();

    await mountDsSourceBar({
      client,
      storage: session,
      reload,
      currentUrl: () => '/compare/button?density=compact#events'
    });

    const bar = document.getElementById('koba-ds-source')!;
    const select = getByLabelText<HTMLSelectElement>(bar, 'Usar origem');
    const selectBefore = select;
    fireEvent.change(select, { target: { value: 'alpha-integrada' } });
    const apply = getByRole<HTMLButtonElement>(bar, 'button', {
      name: 'Aplicar origem e recarregar Koba'
    });
    apply.focus();
    fireEvent.click(apply);

    await vi.waitFor(() => expect(reload).toHaveBeenCalledOnce());

    expect(bar.querySelector('select')).toBe(selectBefore);
    expect(client.activate).toHaveBeenCalledWith(
      { candidateId: 'alpha-integrada', expectedRevision: 3 },
      expect.any(Function)
    );
    expect(
      session.getItem(dsSourceBarInternals.RETURN_MARKER_KEY)
    ).toContain('/compare/button?density=compact#events');
  });

  it('mantém a origem anterior, exibe alert e oferece retry em falha', async () => {
    const failedSnapshot = localSnapshot({
      phase: 'failed',
      lastFailure: {
        code: 'VALIDATION_FAILED',
        stage: 'validate',
        message: 'O manifesto do profile é incompatível.',
        previousSourcePreserved: true,
        retryable: true,
        candidateId: 'alpha-integrada',
        diagnostics: ['docs.json ausente']
      }
    });
    const client = createClient({
      ok: false,
      snapshot: failedSnapshot,
      failure: failedSnapshot.lastFailure!
    });

    await mountDsSourceBar({ client, storage: storage() });

    const bar = document.getElementById('koba-ds-source')!;
    fireEvent.change(getByLabelText(bar, 'Usar origem'), {
      target: { value: 'alpha-integrada' }
    });
    fireEvent.click(
      getByRole(bar, 'button', { name: 'Aplicar origem e recarregar Koba' })
    );

    await vi.waitFor(() =>
      expect(getByRole(bar, 'alert').textContent).toContain(
        'A origem anterior continua ativa'
      )
    );

    expect(bar.textContent).toContain('Checkout local');
    expect(getByRole(bar, 'button', { name: 'Tentar novamente' })).toBeTruthy();
    fireEvent.click(getByRole(bar, 'button', { name: 'Ver diagnóstico' }));
    expect(bar.textContent).toContain('Código VALIDATION_FAILED · etapa validate');
    expect(bar.textContent).toContain('docs.json ausente');
  });

  it('anuncia STALE_REVISION mesmo quando o snapshot não contém lastFailure', async () => {
    const failure = {
      code: 'STALE_REVISION',
      stage: 'prepare' as const,
      message: 'A origem ativa mudou. Confirme novamente.',
      previousSourcePreserved: true,
      retryable: true,
      candidateId: 'alpha-integrada',
      diagnostics: []
    };
    const client = createClient({
      ok: false,
      snapshot: localSnapshot({ revision: 4 }),
      failure
    });

    await mountDsSourceBar({ client, storage: storage() });
    const bar = document.getElementById('koba-ds-source')!;
    const apply = getByRole<HTMLButtonElement>(bar, 'button', {
      name: 'Aplicar origem e recarregar Koba'
    });
    fireEvent.change(getByLabelText(bar, 'Usar origem'), {
      target: { value: 'alpha-integrada' }
    });
    apply.focus();
    fireEvent.click(apply);

    await vi.waitFor(() =>
      expect(getByRole(bar, 'alert').textContent).toContain(
        'A origem ativa mudou'
      )
    );
    expect(document.activeElement).toBe(apply);
    expect(getByRole(bar, 'alert')).toBeTruthy();
  });

  it('anuncia BUSY e acompanha a operação alheia até um snapshot estável', async () => {
    let continuePolling = () => undefined;
    const wait = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          continuePolling = resolve;
        })
    );
    const busySnapshot = localSnapshot({
      phase: 'preparing',
      operation: {
        id: 'operation-other',
        phase: 'preparing',
        message: 'Outra operação está preparando o profile.',
        candidateId: 'alpha-integrada'
      }
    });
    const client: DsSourceClient = {
      inspect: vi
        .fn()
        .mockResolvedValueOnce(localSnapshot())
        .mockResolvedValueOnce(localSnapshot()),
      activate: vi.fn().mockResolvedValue({
        ok: false,
        snapshot: busySnapshot,
        failure: {
          code: 'BUSY',
          stage: 'prepare',
          message: 'Outra troca de origem já está em andamento.',
          previousSourcePreserved: true,
          retryable: true,
          candidateId: 'alpha-integrada',
          diagnostics: []
        }
      })
    };

    await mountDsSourceBar({ client, storage: storage(), wait });
    const bar = document.getElementById('koba-ds-source')!;
    fireEvent.change(getByLabelText(bar, 'Usar origem'), {
      target: { value: 'alpha-integrada' }
    });
    fireEvent.click(
      getByRole(bar, 'button', { name: 'Aplicar origem e recarregar Koba' })
    );

    await vi.waitFor(() =>
      expect(getByRole(bar, 'alert').textContent).toContain(
        'Outra troca de origem'
      )
    );
    expect(queryByRole(bar, 'button', { name: 'Tentar novamente' })).toBeNull();

    continuePolling();
    await vi.waitFor(() => expect(queryByRole(bar, 'alert')).toBeNull());
    expect(client.inspect).toHaveBeenCalledTimes(2);
  });

  it('não afirma rollback preservado quando a comunicação e a inspeção falham', async () => {
    const client: DsSourceClient = {
      inspect: vi
        .fn()
        .mockResolvedValueOnce(localSnapshot())
        .mockRejectedValue(new Error('supervisor indisponível')),
      activate: vi.fn().mockRejectedValue(new Error('conexão interrompida'))
    };

    await mountDsSourceBar({
      client,
      storage: storage(),
      wait: async () => undefined
    });
    const bar = document.getElementById('koba-ds-source')!;
    fireEvent.change(getByLabelText(bar, 'Usar origem'), {
      target: { value: 'alpha-integrada' }
    });
    fireEvent.click(
      getByRole(bar, 'button', { name: 'Aplicar origem e recarregar Koba' })
    );

    await vi.waitFor(() =>
      expect(getByRole(bar, 'alert').textContent).toContain(
        'não pôde ser confirmado'
      )
    );
    expect(getByRole(bar, 'alert').textContent).toContain(
      'Não foi possível comprovar a restauração'
    );
  });

  it('restaura retry persistido somente quando o snapshot contém candidateId', async () => {
    const failedSnapshot = localSnapshot({
      phase: 'failed',
      lastFailure: {
        code: 'VALIDATION_FAILED',
        stage: 'validate',
        message: 'Falha persistida.',
        previousSourcePreserved: true,
        retryable: true,
        candidateId: 'alpha-integrada',
        diagnostics: []
      }
    });
    const client: DsSourceClient = {
      inspect: vi.fn().mockResolvedValue(failedSnapshot),
      activate: vi.fn().mockResolvedValue({
        ok: false,
        snapshot: failedSnapshot,
        failure: failedSnapshot.lastFailure!
      })
    };

    await mountDsSourceBar({ client, storage: storage() });
    const retry = getByRole(document.body, 'button', {
      name: 'Tentar novamente'
    });
    fireEvent.click(retry);

    await vi.waitFor(() => expect(client.activate).toHaveBeenCalledOnce());
    expect(client.activate).toHaveBeenCalledWith(
      { candidateId: 'alpha-integrada', expectedRevision: 3 },
      expect.any(Function)
    );
  });

  it('apresenta build de QA somente para leitura', async () => {
    const client: DsSourceClient = {
      inspect: vi.fn().mockResolvedValue({
        ...publishedSnapshot(),
        mode: 'build-readonly',
        candidates: []
      }),
      activate: vi.fn()
    };

    await mountDsSourceBar({ client, storage: storage() });

    const bar = document.getElementById('koba-ds-source')!;
    expect(bar.textContent).toContain('Publicado');
    expect(bar.textContent).toContain('Alpha integrada');
    expect(queryByRole(bar, 'combobox')).toBeNull();
    expect(
      queryByRole(bar, 'button', { name: 'Aplicar origem e recarregar Koba' })
    ).toBeNull();
    expect(getByRole(bar, 'button', { name: 'Ver detalhes' })).toBeTruthy();
    fireEvent.click(getByRole(bar, 'button', { name: 'Ver detalhes' }));
    expect(bar.textContent).toContain('sha256:1234567890abcdef');
  });

  it('anuncia uma ativação após reload, restaura o foco e consome o marcador', async () => {
    const session = storage();
    session.setItem(
      dsSourceBarInternals.RETURN_MARKER_KEY,
      JSON.stringify({
        url: '/compare/button?density=compact#events',
        message: 'Alpha integrada está ativa.'
      })
    );

    await mountDsSourceBar({
      client: createClient({
        ok: true,
        changed: false,
        snapshot: localSnapshot()
      }),
      storage: session,
      currentUrl: () => '/compare/button?density=compact#events',
      requestFrame: (callback) => {
        callback(0);
        return 1;
      }
    });

    const status = getByRole(document.body, 'status');
    expect(status.textContent).toBe('Alpha integrada está ativa.');
    expect(document.activeElement).toBe(status);
    expect(session.getItem(dsSourceBarInternals.RETURN_MARKER_KEY)).toBeNull();
  });
});
