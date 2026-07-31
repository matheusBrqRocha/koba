import type { ParsedScenarioDefinition } from '@koba/contract';
import { CARD_ACTION_SMOKE_DEFINITION } from './cardActionSmoke';

export { CARD_ACTION_SMOKE_DEFINITION } from './cardActionSmoke';

export const KOBA_SCENARIO_DEFINITIONS: readonly ParsedScenarioDefinition[] =
  Object.freeze([CARD_ACTION_SMOKE_DEFINITION]);
