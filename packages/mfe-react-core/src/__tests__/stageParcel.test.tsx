import React from 'react';
import * as ReactDOMClient from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createStageParcel } from '../stageParcel';
import type { CatalogComponent } from '../types/catalog.types';

vi.mock('@gol-smiles/tangerina-react', () => ({
  TgrButtonIcon: (props: Record<string, unknown>) => (
    <div data-testid="tgr-button-icon" data-label={String(props.label)} />
  )
}));

const BUTTON: CatalogComponent = {
  key: 'button-icon',
  tag: 'tgr-button-icon',
  name: 'Button Icon',
  description: '',
  reactExport: 'TgrButtonIcon',
  props: [],
  events: [{ event: 'tgrClick', reactProp: 'onTgrClick' }],
  slots: [{ name: '', defaultContent: '<svg></svg>' }],
  initialArgs: { label: 'Ação' }
};

afterEach(() => {
  document.body.innerHTML = '';
});

describe('createStageParcel', () => {
  it('expõe os 4 lifecycles de parcel do single-spa', () => {
    const parcel = createStageParcel({ React, ReactDOMClient });
    expect(typeof parcel.bootstrap).toBe('function');
    expect(typeof parcel.mount).toBe('function');
    expect(typeof parcel.unmount).toBe('function');
    expect(typeof parcel.update).toBe('function');
  });

  it('monta o CompareStage do componente no domElement e desmonta limpo', async () => {
    const parcel = createStageParcel({ React, ReactDOMClient });
    const host = document.createElement('div');
    document.body.appendChild(host);

    await parcel.bootstrap({});
    await parcel.mount({ domElement: host, componentKey: 'button-icon', catalog: [BUTTON] });
    expect(host.querySelector('.koba-react-compare')).not.toBeNull();

    await parcel.unmount({ domElement: host });
    expect(host.querySelector('.koba-react-compare')).toBeNull();
  });

  it('não renderiza nada quando o componentKey não existe no catálogo', async () => {
    const parcel = createStageParcel({ React, ReactDOMClient });
    const host = document.createElement('div');
    document.body.appendChild(host);

    await parcel.bootstrap({});
    await parcel.mount({ domElement: host, componentKey: 'inexistente', catalog: [BUTTON] });
    expect(host.querySelector('.koba-react-compare')).toBeNull();

    await parcel.unmount({ domElement: host });
  });
});
