import {
  parseScenario,
  type ParsedScenarioDefinition,
  type ScenarioDefinition,
  type ScenarioLocalizedText
} from '@koba/contract';

const localized = (
  ptBr: string,
  enUs: string,
  es: string
): ScenarioLocalizedText => ({ 'pt-BR': ptBr, 'en-US': enUs, es });

const source = {
  schemaVersion: 1,
  key: 'card-action-smoke',
  name: 'Ação em card',
  description:
    'Valida conteúdo projetado, ações repetidas, eventos e estado de carregamento.',
  category: 'Smoke',
  tags: ['card', 'ação', 'slots', 'acessibilidade'],
  root: {
    kind: 'section',
    id: 'root',
    title: localized(
      'Revisar uma ação',
      'Review an action',
      'Revisar una acción'
    ),
    description: localized(
      'Confirme os dados antes de continuar.',
      'Confirm the information before continuing.',
      'Confirma los datos antes de continuar.'
    ),
    children: [
      {
        kind: 'component',
        id: 'review-card',
        componentKey: 'card',
        slots: [
          {
            kind: 'slot',
            id: 'review-card-default-slot',
            name: '',
            children: [
              {
                kind: 'stack',
                id: 'review-card-content',
                gap: 'md',
                align: 'stretch',
                children: [
                  {
                    kind: 'heading',
                    id: 'review-heading',
                    text: localized(
                      'Confira sua seleção',
                      'Review your selection',
                      'Revisa tu selección'
                    )
                  },
                  {
                    kind: 'text',
                    id: 'review-copy',
                    as: 'p',
                    text: localized(
                      'Os dados abaixo serão usados para concluir a ação.',
                      'The information below will be used to complete the action.',
                      'Los datos siguientes se usarán para completar la acción.'
                    )
                  },
                  {
                    kind: 'row',
                    id: 'review-actions',
                    gap: 'sm',
                    align: 'center',
                    justify: 'start',
                    children: [
                      {
                        kind: 'component',
                        id: 'continue-action',
                        componentKey: 'button',
                        props: { variant: 'primary' },
                        localizedProps: {
                          label: localized('Continuar', 'Continue', 'Continuar')
                        }
                      },
                      {
                        kind: 'component',
                        id: 'back-action',
                        componentKey: 'button',
                        props: { variant: 'secondary' },
                        localizedProps: {
                          label: localized('Voltar', 'Back', 'Volver')
                        }
                      }
                    ]
                  }
                ]
              }
            ]
          }
        ]
      },
      {
        kind: 'section',
        id: 'validation-section',
        title: localized(
          'Componente em validação',
          'Component under validation',
          'Componente en validación'
        ),
        description: localized(
          'Estado auxiliar incluído no mesmo fluxo.',
          'Supporting state included in the same flow.',
          'Estado auxiliar incluido en el mismo flujo.'
        ),
        children: [
          {
            kind: 'component',
            id: 'validation-loading',
            componentKey: 'loading',
            localizedProps: {
              ariaLabel: localized(
                'Validando dados',
                'Validating information',
                'Validando datos'
              )
            }
          }
        ]
      }
    ]
  }
} as const satisfies ScenarioDefinition;

const parsed = parseScenario(source);
if (parsed.status !== 'parsed') {
  const summary = parsed.diagnostics
    .map((item) => `${item.code}@${item.path}`)
    .join(', ');
  throw new Error(`Invalid Koba scenario card-action-smoke: ${summary}`);
}

export const CARD_ACTION_SMOKE_DEFINITION: ParsedScenarioDefinition =
  parsed.definition;
