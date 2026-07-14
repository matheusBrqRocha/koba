import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it } from 'vitest';
import type { CompareState } from '../../types/compare.types';
import { COMPARE_STATE_EVENT } from '../../utils/compare-state';
import { CompareStateService } from '../compare-state.service';

const SHELL_STATE: CompareState = {
  componentKey: 'button-icon',
  props: { label: 'Vindo do shell' },
  slots: { '': '<svg></svg>' }
};

const publishFromShell = (state: CompareState): void => {
  window.dispatchEvent(new CustomEvent(COMPARE_STATE_EVENT, { detail: state }));
};

describe('CompareStateService', () => {
  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('começa sem nenhum estado transmitido', () => {
    const service = TestBed.inject(CompareStateService);

    expect(service.latest()).toBeNull();
  });

  it('atualiza o signal quando o shell publica koba:compare-state', () => {
    const service = TestBed.inject(CompareStateService);

    publishFromShell(SHELL_STATE);

    expect(service.latest()).toEqual(SHELL_STATE);
  });

  it('reflete sempre a última publicação do shell', () => {
    const service = TestBed.inject(CompareStateService);

    publishFromShell(SHELL_STATE);
    publishFromShell({ ...SHELL_STATE, props: { label: 'Atualizado' } });

    expect(service.latest()?.props.label).toBe('Atualizado');
  });

  it('para de ouvir o shell após o destroy do injector', () => {
    const service = TestBed.inject(CompareStateService);
    const before = service.latest();

    TestBed.resetTestingModule();
    publishFromShell(SHELL_STATE);

    expect(service.latest()).toBe(before);
  });
});
