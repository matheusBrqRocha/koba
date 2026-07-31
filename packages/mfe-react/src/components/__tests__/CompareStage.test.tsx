import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CatalogComponent } from '../../types/catalog.types';
import type { CompareState } from '../../types/compare.types';
import {
  COMPARE_STATE_EVENT,
  KOBA_ENVIRONMENT_STATE_EVENT,
  defaultEnvironmentState
} from '@koba/contract';
import { CompareStage } from '../CompareStage';
import { GenericStage } from '../GenericStage';

vi.mock('@gol-smiles/tangerina-react', async () => {
  const { forwardRef } = await vi.importActual<typeof import('react')>('react');
  return {
    TgrButtonIcon: forwardRef<HTMLDivElement, Record<string, unknown>>(
      (props, ref) => (
        <div
          ref={ref}
          data-testid="tgr-button-icon"
          data-label={String(props.label)}
          data-variant={String(props.variant)}
          data-locale={String(
            (props.locale as { code?: string } | undefined)?.code ??
              props.locale ??
              ''
          )}
        />
      )
    ),
    TgrCard: forwardRef<HTMLDivElement, Record<string, unknown>>(
      (_props, ref) => <div ref={ref} data-testid="tgr-card" />
    )
  };
});

const COMPONENT: CatalogComponent = {
  key: 'button-icon',
  tag: 'tgr-button-icon',
  name: 'Button Icon',
  description: '',
  reactExport: 'TgrButtonIcon',
  props: [],
  events: [{ event: 'tgrClick', reactProp: 'onTgrClick' }],
  slots: [{ name: '', defaultContent: '<svg></svg>' }],
  initialArgs: { label: 'Ação', variant: 'default' }
};

const publishFromShell = (state: CompareState): void => {
  window.dispatchEvent(new CustomEvent(COMPARE_STATE_EVENT, { detail: state }));
};

describe('CompareStage', () => {
  afterEach(() => {
    history.replaceState(null, '', '/');
  });

  it('identifica o lado como React 18 consumindo @gol-smiles/tangerina-react', () => {
    render(<CompareStage component={COMPONENT} />);

    expect(screen.getByText('React 18')).toBeInTheDocument();
    expect(screen.getByText('@gol-smiles/tangerina-react')).toBeInTheDocument();
  });

  it('repassa o estado da URL como props do componente resolvido pelo reactExport', () => {
    const persisted = JSON.stringify({
      componentKey: 'button-icon',
      props: { label: 'Da URL', variant: 'container' },
      slots: { '': '<svg></svg>' }
    });
    history.replaceState(null, '', `/compare/button-icon?state=${encodeURIComponent(persisted)}`);
    render(<CompareStage component={COMPONENT} />);

    const buttonIcon = screen.getByTestId('tgr-button-icon');
    expect(buttonIcon).toHaveAttribute('data-label', 'Da URL');
    expect(buttonIcon).toHaveAttribute('data-variant', 'container');
  });

  it('re-renderiza o componente quando o shell publica novo estado', () => {
    render(<CompareStage component={COMPONENT} />);

    act(() =>
      publishFromShell({
        componentKey: 'button-icon',
        props: { label: 'Publicado', variant: 'container' },
        slots: { '': '<svg></svg>' }
      })
    );

    const buttonIcon = screen.getByTestId('tgr-button-icon');
    expect(buttonIcon).toHaveAttribute('data-label', 'Publicado');
    expect(buttonIcon).toHaveAttribute('data-variant', 'container');
  });

  it('aplica o mesmo objeto locale e lang no boundary React', () => {
    const localized: CatalogComponent = {
      ...COMPONENT,
      props: [
        {
          name: 'locale',
          kind: 'json',
          default: null,
          type: 'Locale',
          resolvedType: 'import("date-fns/locale").Locale'
        }
      ],
      initialArgs: { ...COMPONENT.initialArgs, locale: null },
      slots: [
        {
          name: '',
          defaultContent: '<button type="button">Ação do slot</button>'
        }
      ]
    };
    render(<CompareStage component={localized} />);
    const initialHost = screen.getByTestId('tgr-button-icon');
    const slottedButton = initialHost.querySelector('button')!;
    slottedButton.focus();

    act(() =>
      window.dispatchEvent(
        new CustomEvent(KOBA_ENVIRONMENT_STATE_EVENT, {
          detail: { ...defaultEnvironmentState(), locale: 'en-US' }
        })
      )
    );

    const host = screen.getByTestId('tgr-button-icon');
    expect(host).toBe(initialHost);
    expect(host.querySelector('button')).toBe(slottedButton);
    expect(document.activeElement).toBe(slottedButton);
    expect(host).toHaveAttribute('data-locale', 'en-US');
    expect(host).toHaveAttribute('lang', 'en-US');
  });

  it('reaplica lang ao trocar o componente com locale constante', () => {
    const { rerender } = render(
      <GenericStage
        component={COMPONENT}
        props={COMPONENT.initialArgs}
        slots={{ '': '<button type="button">Slot inicial</button>' }}
      />
    );
    const card: CatalogComponent = {
      ...COMPONENT,
      key: 'card',
      tag: 'tgr-card',
      name: 'Card',
      reactExport: 'TgrCard',
      initialArgs: {}
    };

    rerender(<GenericStage component={card} props={{}} slots={{}} />);

    expect(screen.getByTestId('tgr-card')).toHaveAttribute('lang', 'pt-BR');
    expect(screen.getByTestId('tgr-card')).toHaveAttribute(
      'data-koba-locale',
      'pt-BR'
    );
  });

  it('usa o manifesto para explicar wrapper React ausente antes de tentar renderizar', () => {
    render(
      <CompareStage
        component={{
          ...COMPONENT,
          runtimes: {
            wc: {
              available: true,
              packageName: '@gol-smiles/tangerina-web-core',
              kind: 'custom-element',
              name: 'tgr-button-icon'
            },
            react: {
              available: false,
              packageName: '@gol-smiles/tangerina-react',
              kind: 'named-export',
              name: 'TgrButtonIcon',
              reason: 'Export ausente'
            },
            angular: {
              available: true,
              packageName: '@gol-smiles/tangerina-angular',
              kind: 'directive',
              name: 'TgrButtonIcon'
            }
          }
        }}
      />
    );

    expect(screen.queryByTestId('tgr-button-icon')).not.toBeInTheDocument();
    expect(screen.getByText(/não é exportado por/)).toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { name: 'Event Inspector' })
    ).not.toBeInTheDocument();
  });
});
