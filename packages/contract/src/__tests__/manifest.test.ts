import { describe, expect, it } from 'vitest';
import type { CatalogComponent, RuntimeBinding } from '../types';
import { runtimeCoverageText } from '../manifest';

const binding = (
  available: boolean,
  packageName: RuntimeBinding['packageName'],
  kind: RuntimeBinding['kind'],
  name: string
): RuntimeBinding => ({ available, packageName, kind, name });

const component = (availability: {
  wc: boolean;
  react: boolean;
  angular: boolean;
}): CatalogComponent => ({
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
    wc: binding(
      availability.wc,
      '@gol-smiles/tangerina-web-core',
      'custom-element',
      'tgr-button'
    ),
    react: binding(
      availability.react,
      '@gol-smiles/tangerina-react',
      'named-export',
      'TgrButton'
    ),
    angular: binding(
      availability.angular,
      '@gol-smiles/tangerina-angular',
      'directive',
      'TgrButton'
    )
  }
});

describe('runtimeCoverageText', () => {
  it('resume cobertura completa sem exigir comparação mental', () => {
    expect(
      runtimeCoverageText(component({ wc: true, react: true, angular: true }))
    ).toBe('3/3 runtimes · WC, React e Angular');
  });

  it('nomeia explicitamente o runtime ausente', () => {
    expect(
      runtimeCoverageText(component({ wc: true, react: false, angular: true }))
    ).toBe('2/3 runtimes · ausente: React');
  });

  it('explica quando nenhum runtime está disponível', () => {
    expect(
      runtimeCoverageText(component({ wc: false, react: false, angular: false }))
    ).toBe('0/3 runtimes · nenhum disponível');
  });
});
