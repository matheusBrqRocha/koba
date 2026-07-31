import { describe, expect, it } from 'vitest';
import {
  guardApplicationActivity,
  matchesApplicationActivity
} from '../applicationActivity';

const locationAt = (path: string): Location =>
  new URL(path, 'http://localhost') as unknown as Location;

describe('applicationActivity', () => {
  it('preserva a semântica OR de arrays do single-spa-layout', () => {
    const activity = [
      (location: Location) => location.pathname.startsWith('/compare'),
      '/wc'
    ];

    expect(matchesApplicationActivity(activity, locationAt('/compare/button'))).toBe(
      true
    );
    expect(matchesApplicationActivity(activity, locationAt('/wc/button'))).toBe(
      true
    );
    expect(matchesApplicationActivity(activity, locationAt('/inventory'))).toBe(
      false
    );
  });

  it('compõe o guard como AND sem chamar array como função', () => {
    const guarded = guardApplicationActivity(
      [(location) => location.pathname.startsWith('/compare')],
      (location) => location.pathname === '/compare/button'
    );

    expect(guarded(locationAt('/compare/button'))).toBe(false);
    expect(guarded(locationAt('/compare/select'))).toBe(true);
  });
});
