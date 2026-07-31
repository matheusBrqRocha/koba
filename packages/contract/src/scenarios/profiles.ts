import { deepFreezeScenarioValue } from './json';
import type {
  ScenarioComponentProfile,
  ScenarioComponentProfiles
} from './compilerTypes';

export const SCENARIO_COMPILER_VERSION = 1 as const;
export const SCENARIO_PROFILE_VERSION = 1 as const;

const foundationProfiles = {
  button: {
    componentKey: 'button',
    interactiveWhen: 'always',
    nameRule: {
      kind: 'required',
      namePropsByPrecedence: ['ariaLabel', 'label'],
      labelledBySatisfiesName: false
    },
    allowedRelationships: [],
    urlPropNames: [],
    localizedPropNames: ['ariaLabel', 'label']
  },
  'button-icon': {
    componentKey: 'button-icon',
    interactiveWhen: 'always',
    nameRule: {
      kind: 'required',
      namePropsByPrecedence: ['label'],
      labelledBySatisfiesName: false
    },
    allowedRelationships: [],
    urlPropNames: [],
    localizedPropNames: ['label', 'notificationLabel'],
    requiredLocalizedProps: [
      {
        prop: 'notificationLabel',
        when: { kind: 'truthy', prop: 'notification' }
      }
    ]
  },
  card: {
    componentKey: 'card',
    interactiveWhen: {
      kind: 'any',
      conditions: [
        { kind: 'truthy', prop: 'clickable' },
        { kind: 'non-empty', prop: 'href' }
      ]
    },
    nameRule: {
      kind: 'conditional',
      when: {
        kind: 'any',
        conditions: [
          { kind: 'truthy', prop: 'clickable' },
          { kind: 'non-empty', prop: 'href' }
        ]
      },
      namePropsByPrecedence: ['ariaLabel'],
      labelledBySatisfiesName: false
    },
    allowedRelationships: [],
    urlPropNames: ['href'],
    localizedPropNames: ['ariaLabel'],
    forbidInteractiveDescendantsWhen: {
      kind: 'any',
      conditions: [
        { kind: 'truthy', prop: 'clickable' },
        { kind: 'non-empty', prop: 'href' }
      ]
    }
  },
  loading: {
    componentKey: 'loading',
    interactiveWhen: 'never',
    nameRule: {
      kind: 'required',
      namePropsByPrecedence: ['ariaLabel'],
      labelledBySatisfiesName: false
    },
    allowedRelationships: [],
    urlPropNames: [],
    localizedPropNames: ['ariaLabel']
  }
} as const satisfies Readonly<Record<string, ScenarioComponentProfile>>;

export const SCENARIO_COMPONENT_PROFILES: ScenarioComponentProfiles =
  deepFreezeScenarioValue(foundationProfiles);
