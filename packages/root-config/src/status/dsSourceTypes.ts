export type DsSourceMode = 'dev' | 'build-readonly';

export type DsSourceKind = 'local' | 'published';

export type DsSourcePhase =
  | 'idle'
  | 'preparing'
  | 'validating'
  | 'restarting'
  | 'rollback'
  | 'ready'
  | 'failed'
  | 'fatal';

export interface DsPackageSummary {
  readonly name: string;
  readonly version: string;
  readonly source: 'local' | 'registry' | 'tarball';
  readonly integrity?: string;
}

export interface DsSourceIdentity {
  readonly kind: DsSourceKind;
  readonly id: string;
  readonly label: string;
  readonly fingerprint?: string;
  readonly branch?: string;
  readonly commit?: string;
  readonly dirty?: boolean;
  readonly buildFresh?: boolean;
  readonly manifest?: ManifestSummary;
  readonly packages: readonly DsPackageSummary[];
}

export interface DsSourceCandidate {
  readonly kind: DsSourceKind;
  readonly id: string;
  readonly label: string;
  readonly description?: string;
  readonly availability: 'selectable' | 'configuration-error';
  readonly diagnostics: readonly string[];
}

export interface DsSourceFailure {
  readonly code: string;
  readonly stage: 'resolve' | 'prepare' | 'validate' | 'restart' | 'rollback';
  readonly message: string;
  readonly previousSourcePreserved: boolean;
  readonly retryable: boolean;
  readonly candidateId?: string;
  readonly diagnostics: readonly (
      | string
      | {
        readonly packageName?: string;
        readonly message: string;
      }
  )[];
}

export interface DsSourceOperation {
  readonly id: string;
  readonly phase: Exclude<DsSourcePhase, 'idle' | 'ready' | 'failed' | 'fatal'>;
  readonly message: string;
  readonly candidateId: string;
}

export interface DsSourceSnapshot {
  readonly schemaVersion: 1;
  readonly mode: DsSourceMode;
  readonly revision: number;
  readonly phase: DsSourcePhase;
  readonly active: DsSourceIdentity;
  readonly candidates: readonly DsSourceCandidate[];
  readonly operation?: DsSourceOperation;
  readonly lastFailure?: DsSourceFailure;
}

export interface ContextAnnouncement {
  readonly eventId: string;
  readonly correlationId: string;
  readonly producer: 'source' | 'environment';
  readonly sequence: number;
  readonly kind: 'progress' | 'success' | 'failure' | 'confirmation';
  readonly priority: 'polite' | 'assertive';
  readonly message: string;
}

export interface DsSourceUiSnapshot {
  readonly source: DsSourceSnapshot;
  readonly selectedCandidateId: string;
  readonly busy: boolean;
  readonly canApply: boolean;
  readonly retryCandidateId?: string;
  readonly canRetry: boolean;
  readonly announcement?: ContextAnnouncement;
}

export interface DsSourceController {
  getSnapshot(): DsSourceUiSnapshot;
  subscribe(listener: (snapshot: DsSourceUiSnapshot) => void): () => void;
  selectCandidate(candidateId: string): void;
  applySelection(): Promise<void>;
  retry(): Promise<void>;
  dispose(): void;
}

export interface ActivateDsSourceCommand {
  readonly candidateId: string;
  readonly expectedRevision: number;
}

export type ActivateDsSourceResult =
  | {
      ok: true;
      changed: boolean;
      snapshot: DsSourceSnapshot;
    }
  | {
      ok: false;
      snapshot: DsSourceSnapshot;
      failure: DsSourceFailure;
    };

export interface DsSourceClient {
  inspect(): Promise<DsSourceSnapshot>;
  activate(
    command: ActivateDsSourceCommand,
    onProgress: (snapshot: DsSourceSnapshot) => void
  ): Promise<ActivateDsSourceResult>;
}
import type { ManifestSummary } from '@koba/contract';
