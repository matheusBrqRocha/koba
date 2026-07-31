import type { ControlSpec, NormalizedCatalogComponent } from '../types';
import type {
  ScenarioComponentProfile,
  ScenarioLeafPropCondition,
  ScenarioPropCondition
} from './compilerTypes';

const uniqueValues = (values: readonly string[]): boolean =>
  new Set(values).size === values.length;

const acceptsString = (control: ControlSpec): boolean =>
  control.kind === 'text' || control.kind === 'select';

const conditionLeaves = (
  condition: ScenarioPropCondition
): readonly ScenarioLeafPropCondition[] =>
  condition.kind === 'any' ? condition.conditions : [condition];

const conditionProblems = (
  condition: ScenarioPropCondition,
  controls: ReadonlyMap<string, ControlSpec>,
  location: string
): string[] => {
  const problems: string[] = [];
  const leaves = conditionLeaves(condition);
  if (condition.kind === 'any' && leaves.length === 0) {
    problems.push(`${location} must contain at least one condition.`);
  }
  leaves.forEach((leaf, index) => {
    const control = controls.get(leaf.prop);
    const leafLocation = `${location}[${index}]`;
    if (!control) {
      problems.push(`${leafLocation} references unknown prop "${leaf.prop}".`);
      return;
    }
    if (leaf.kind === 'non-empty' && !acceptsString(control)) {
      problems.push(
        `${leafLocation} requires "${leaf.prop}" to accept string values.`
      );
    }
    if (leaf.kind === 'truthy' && control.kind === 'json') {
      problems.push(
        `${leafLocation} cannot evaluate JSON prop "${leaf.prop}" as truthy.`
      );
    }
  });
  return problems;
};

export const scenarioProfileProblems = (
  recordKey: string,
  profile: ScenarioComponentProfile,
  component: NormalizedCatalogComponent
): readonly string[] => {
  const problems: string[] = [];
  if (
    recordKey !== profile.componentKey ||
    profile.componentKey !== component.key
  ) {
    problems.push(
      `Profile key "${recordKey}", componentKey "${profile.componentKey}" and catalog key "${component.key}" must match.`
    );
  }

  const controls = new Map<string, ControlSpec>();
  component.props.forEach((control) => {
    if (controls.has(control.name)) {
      problems.push(`Catalog prop "${control.name}" is duplicated.`);
    }
    controls.set(control.name, control);
  });

  const relationshipValues = profile.allowedRelationships;
  if (!uniqueValues(relationshipValues)) {
    problems.push('allowedRelationships contains duplicates.');
  }
  if (!uniqueValues(profile.urlPropNames)) {
    problems.push('urlPropNames contains duplicates.');
  }
  if (!uniqueValues(profile.localizedPropNames)) {
    problems.push('localizedPropNames contains duplicates.');
  }

  const requireStringControl = (prop: string, location: string): void => {
    const control = controls.get(prop);
    if (!control) {
      problems.push(`${location} references unknown prop "${prop}".`);
      return;
    }
    if (!acceptsString(control)) {
      problems.push(`${location} requires "${prop}" to accept string values.`);
    }
  };

  profile.localizedPropNames.forEach((prop, index) =>
    requireStringControl(prop, `localizedPropNames[${index}]`)
  );
  profile.urlPropNames.forEach((prop, index) =>
    requireStringControl(prop, `urlPropNames[${index}]`)
  );

  if (profile.nameRule.kind !== 'decorative-allowed') {
    if (profile.nameRule.namePropsByPrecedence.length === 0) {
      problems.push('namePropsByPrecedence must not be empty.');
    }
    if (!uniqueValues(profile.nameRule.namePropsByPrecedence)) {
      problems.push('namePropsByPrecedence contains duplicates.');
    }
    profile.nameRule.namePropsByPrecedence.forEach((prop, index) =>
      requireStringControl(prop, `namePropsByPrecedence[${index}]`)
    );
    if (profile.nameRule.kind === 'conditional') {
      problems.push(
        ...conditionProblems(profile.nameRule.when, controls, 'nameRule.when')
      );
    }
  }

  if (
    profile.interactiveWhen !== 'always' &&
    profile.interactiveWhen !== 'never'
  ) {
    problems.push(
      ...conditionProblems(
        profile.interactiveWhen,
        controls,
        'interactiveWhen'
      )
    );
  }

  profile.requiredLocalizedProps?.forEach((requirement, index) => {
    const location = `requiredLocalizedProps[${index}]`;
    if (!profile.localizedPropNames.includes(requirement.prop)) {
      problems.push(
        `${location}.prop "${requirement.prop}" must also be listed in localizedPropNames.`
      );
    }
    requireStringControl(requirement.prop, `${location}.prop`);
    problems.push(
      ...conditionProblems(requirement.when, controls, `${location}.when`)
    );
  });

  if (profile.forbidInteractiveDescendantsWhen) {
    problems.push(
      ...conditionProblems(
        profile.forbidInteractiveDescendantsWhen,
        controls,
        'forbidInteractiveDescendantsWhen'
      )
    );
  }

  return problems;
};
