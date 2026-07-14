import type { Meta, StoryObj } from '@storybook/web-components';
import { html } from 'lit';

const defaultIcon = html`<svg data-fixture-icon></svg>`;

type Args = {
  variant: 'default' | 'container';
  label: string;
};

const meta: Meta<Args> = {
  title: 'Action/Button Icon',
  component: 'tgr-button-icon',
  args: {
    variant: 'default',
    label: 'Ação'
  },
  argTypes: {
    variant: { control: 'select', options: ['default', 'container'] },
    label: { control: 'text' }
  },
  render: ({ variant, label }) => html`
    <tgr-button-icon variant=${variant} label=${label}>${defaultIcon}</tgr-button-icon>
  `
};
export default meta;

type Story = StoryObj<Args>;

export const Large: Story = { args: { variant: 'default' } };
