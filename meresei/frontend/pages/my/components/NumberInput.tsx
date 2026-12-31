import React, { useLayoutEffect, useRef } from 'react';

interface NumberInputProps {
  label: string;
  name: string;
  value: string | number | undefined;
  onChange: (event: React.ChangeEvent<HTMLInputElement>) => void;
  onStep: (name: string, direction: 1 | -1, caret: number) => [number, number] | null;
  placeholder?: string;
  wide?: boolean;
}

const NumberInput: React.FC<NumberInputProps> = ({ label, name, value, onChange, onStep, placeholder, wide }) => {
  const inputRef  = useRef<HTMLInputElement>(null);
  const selection = useRef<[number, number] | null>(null);

  useLayoutEffect(() => {
    if (selection.current) inputRef.current?.setSelectionRange(...selection.current);
    selection.current = null;
  }, [value]);

  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
    event.preventDefault();
    selection.current = onStep(name, event.key === 'ArrowUp' ? 1 : -1, event.currentTarget.selectionStart || 0);
  };

  return (
    <input
      ref={inputRef} type="text" autoComplete="off" className={`number-input ${wide ? '-wide' : ''}`}
      aria-label={label} name={name} placeholder={placeholder}
      value={value === undefined ? '' : value} onChange={onChange} onKeyDown={onKeyDown} onFocus={(e) => e.target.select()}
    />
  );
};

export default NumberInput;
