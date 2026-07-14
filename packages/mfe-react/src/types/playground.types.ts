export interface SelectControlProps<TValue extends string> {
  label: string;
  propName: string;
  value: TValue;
  options: readonly TValue[];
  onChange: (value: TValue) => void;
}

export interface ToggleControlProps {
  label: string;
  propName: string;
  description: string;
  checked: boolean;
  onChange: () => void;
}

export interface TextControlProps {
  label: string;
  propName: string;
  value: string;
  onChange: (value: string) => void;
}

export interface NumberControlProps {
  label: string;
  propName: string;
  value: number;
  onChange: (value: number) => void;
}

export interface JsonControlProps {
  label: string;
  propName: string;
  value: unknown;
  onChange: (value: unknown) => void;
}

export interface SlotControlProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
}
