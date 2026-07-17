import type { Framework, RuntimeSpec } from './types';

export const RUNTIME_CATALOG: readonly RuntimeSpec[] = [
  { id: 'react-19', framework: 'react', version: '19', label: 'React 19', module: '@koba/mfe-react19' },
  { id: 'react-18', framework: 'react', version: '18', label: 'React 18', module: '@koba/mfe-react18' },
  { id: 'angular-20', framework: 'angular', version: '20', label: 'Angular 20', module: '@koba/mfe-angular20' },
  { id: 'angular-19', framework: 'angular', version: '19', label: 'Angular 19', module: '@koba/mfe-angular19' }
];

export const findRuntime = (id: string): RuntimeSpec | undefined =>
  RUNTIME_CATALOG.find((runtime) => runtime.id === id);

const firstOf = (framework: Framework): string =>
  RUNTIME_CATALOG.find((runtime) => runtime.framework === framework)!.id;

export const DEFAULT_LEFT = firstOf('react');
export const DEFAULT_RIGHT = firstOf('angular');
