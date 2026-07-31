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
  name: string;
  version: string;
  source: 'local' | 'registry' | 'tarball';
  integrity?: string;
}

export interface DsSourceIdentity {
  kind: DsSourceKind;
  id: string;
  label: string;
  fingerprint?: string;
  branch?: string;
  commit?: string;
  dirty?: boolean;
  buildFresh?: boolean;
  manifest?: ManifestSummary;
  packages: readonly DsPackageSummary[];
}

export interface DsSourceCandidate {
  kind: DsSourceKind;
  id: string;
  label: string;
  description?: string;
  availability: 'selectable' | 'configuration-error';
  diagnostics: readonly string[];
}

export interface DsSourceFailure {
  code: string;
  stage: 'resolve' | 'prepare' | 'validate' | 'restart' | 'rollback';
  message: string;
  previousSourcePreserved: boolean;
  retryable: boolean;
  candidateId?: string;
  diagnostics: readonly (
    | string
    | {
        packageName?: string;
        message: string;
      }
  )[];
}

export interface DsSourceOperation {
  id: string;
  phase: Exclude<DsSourcePhase, 'idle' | 'ready' | 'failed' | 'fatal'>;
  message: string;
  candidateId: string;
}

export interface DsSourceSnapshot {
  schemaVersion: 1;
  mode: DsSourceMode;
  revision: number;
  phase: DsSourcePhase;
  active: DsSourceIdentity;
  candidates: readonly DsSourceCandidate[];
  operation?: DsSourceOperation;
  lastFailure?: DsSourceFailure;
}

export interface ActivateDsSourceCommand {
  candidateId: string;
  expectedRevision: number;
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
