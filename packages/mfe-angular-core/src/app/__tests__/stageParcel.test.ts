import { describe, expect, it } from 'vitest';
import { createStageParcel } from '../../stageParcel';

describe('createStageParcel (Angular)', () => {
  it('expõe os 4 lifecycles de parcel do single-spa', () => {
    const parcel = createStageParcel();
    expect(typeof parcel.bootstrap).toBe('function');
    expect(typeof parcel.mount).toBe('function');
    expect(typeof parcel.unmount).toBe('function');
    expect(typeof parcel.update).toBe('function');
  });

  it('cada chamada devolve um parcel com estado isolado', () => {
    const first = createStageParcel();
    const second = createStageParcel();
    expect(first).not.toBe(second);
    expect(first.mount).not.toBe(second.mount);
  });
});
