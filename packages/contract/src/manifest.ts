import type { CatalogComponent, KobaRuntime } from './types';

const RUNTIME_LABELS: Readonly<Record<KobaRuntime, string>> = {
  wc: 'WC',
  react: 'React',
  angular: 'Angular'
};

export const isRuntimeAvailable = (
  component: CatalogComponent,
  runtime: KobaRuntime
): boolean => component.runtimes?.[runtime].available ?? true;

export const runtimeCoverageText = (component: CatalogComponent): string => {
  if (!component.runtimes) {
    return 'Cobertura de runtimes não informada';
  }
  const runtimes = Object.keys(RUNTIME_LABELS) as KobaRuntime[];
  const available = runtimes
    .filter((runtime) => isRuntimeAvailable(component, runtime))
    .map((runtime) => RUNTIME_LABELS[runtime]);
  const missing = runtimes
    .filter((runtime) => !isRuntimeAvailable(component, runtime))
    .map((runtime) => RUNTIME_LABELS[runtime]);

  if (missing.length === 0) {
    return `${available.length}/3 runtimes · WC, React e Angular`;
  }
  if (available.length === 0) {
    return '0/3 runtimes · nenhum disponível';
  }
  return `${available.length}/3 runtimes · ausente: ${missing.join(', ')}`;
};
