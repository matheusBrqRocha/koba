import { useCallback } from 'react';
import type { ChangeEvent } from 'react';
import type {
  JsonControlProps,
  NumberControlProps,
  SelectControlProps,
  SlotControlProps,
  TextControlProps,
  ToggleControlProps
} from '../types/playground.types';

export const SelectControl = <TValue extends string>({ label, propName, value, options, onChange }: SelectControlProps<TValue>) => {
  const handleChange = useCallback(
    (event: ChangeEvent<HTMLSelectElement>) => {
      onChange(event.target.value as TValue);
    },
    [onChange]
  );

  return (
    <label className="koba-react-control">
      <span className="koba-react-control__heading">
        <span className="koba-react-control__label">{label}</span>
        <span className="koba-react-control__prop">{propName}</span>
      </span>
      <select className="koba-react-control__field" value={value} onChange={handleChange}>
        {options.map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
    </label>
  );
};

export const ToggleControl = ({ label, propName, description, checked, onChange }: ToggleControlProps) => (
  <label className="koba-react-control koba-react-control--toggle">
    <input className="koba-react-control__checkbox" type="checkbox" checked={checked} onChange={onChange} />
    <span className="koba-react-control__toggle-text">
      <span className="koba-react-control__heading">
        <span className="koba-react-control__label">{label}</span>
        <span className="koba-react-control__prop">{propName}</span>
      </span>
      <span className="koba-react-control__description">{description}</span>
    </span>
  </label>
);

export const TextControl = ({ label, propName, value, onChange }: TextControlProps) => {
  const handleChange = useCallback(
    (event: ChangeEvent<HTMLInputElement>) => {
      onChange(event.target.value);
    },
    [onChange]
  );

  return (
    <label className="koba-react-control">
      <span className="koba-react-control__heading">
        <span className="koba-react-control__label">{label}</span>
        <span className="koba-react-control__prop">{propName}</span>
      </span>
      <input className="koba-react-control__field" type="text" value={value} onChange={handleChange} />
    </label>
  );
};

export const NumberControl = ({ label, propName, value, onChange }: NumberControlProps) => {
  const handleChange = useCallback(
    (event: ChangeEvent<HTMLInputElement>) => {
      onChange(Number(event.target.value));
    },
    [onChange]
  );

  return (
    <label className="koba-react-control">
      <span className="koba-react-control__heading">
        <span className="koba-react-control__label">{label}</span>
        <span className="koba-react-control__prop">{propName}</span>
      </span>
      <input className="koba-react-control__field" type="number" value={value} onChange={handleChange} />
    </label>
  );
};

export const JsonControl = ({ label, propName, value, onChange }: JsonControlProps) => {
  const handleChange = useCallback(
    (event: ChangeEvent<HTMLTextAreaElement>) => {
      try {
        onChange(JSON.parse(event.target.value));
      } catch {
        // JSON inválido: mantém o último valor válido até o campo ficar parseável de novo.
      }
    },
    [onChange]
  );

  return (
    <label className="koba-react-control">
      <span className="koba-react-control__heading">
        <span className="koba-react-control__label">{label} (json)</span>
        <span className="koba-react-control__prop">{propName}</span>
      </span>
      <textarea
        className="koba-react-control__field koba-react-control__field--json"
        rows={3}
        defaultValue={JSON.stringify(value ?? null, null, 2)}
        onChange={handleChange}
      />
    </label>
  );
};

export const SlotControl = ({ label, value, onChange }: SlotControlProps) => {
  const handleChange = useCallback(
    (event: ChangeEvent<HTMLTextAreaElement>) => {
      onChange(event.target.value);
    },
    [onChange]
  );

  return (
    <label className="koba-react-control">
      <span className="koba-react-control__heading">
        <span className="koba-react-control__label">{label}</span>
      </span>
      <textarea className="koba-react-control__field" rows={2} value={value} onChange={handleChange} />
    </label>
  );
};
