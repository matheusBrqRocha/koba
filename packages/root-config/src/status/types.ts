export interface DsStatusReport {
  branch: string;
  buildFresh: boolean;
  available: boolean;
  errors: string[];
  warnings: string[];
  infos: string[];
}

export type DsStatusSeverity = 'error' | 'warning' | 'ok';
