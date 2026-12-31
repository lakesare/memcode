import React from 'react';

interface NumberInputProps {
  label: string;
  name: string;
  value: string | number | undefined;
  onChange: (event: React.ChangeEvent<HTMLInputElement>) => void;
  placeholder?: string;
  wide?: boolean;
}

const NumberInput: React.FC<NumberInputProps> = ({ label, name, value, onChange, placeholder, wide }) => (
  <input
    type="text" autoComplete="off" className={`number-input ${wide ? '-wide' : ''}`}
    aria-label={label} name={name} placeholder={placeholder}
    value={value === undefined ? '' : value} onChange={onChange} onFocus={(e) => e.target.select()}
  />
);

export default NumberInput;
