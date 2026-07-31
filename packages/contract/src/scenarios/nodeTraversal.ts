import type { ScenarioNode } from './types';

export const visitScenarioNodes = (
  node: ScenarioNode,
  visitor: (node: ScenarioNode) => void
): void => {
  visitor(node);
  if (node.kind === 'component') {
    node.slots?.forEach((slot) =>
      slot.children.forEach((child) => visitScenarioNodes(child, visitor))
    );
    return;
  }
  if (
    node.kind === 'section' ||
    node.kind === 'stack' ||
    node.kind === 'row' ||
    node.kind === 'grid'
  ) {
    node.children.forEach((child) => visitScenarioNodes(child, visitor));
  }
};
