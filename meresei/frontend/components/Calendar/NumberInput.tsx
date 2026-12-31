import React, { useLayoutEffect, useRef } from 'react';

interface NumberInputProps {
  label: string;
  name: string;
  value: string | number | undefined;
  onChange: (event: React.ChangeEvent<HTMLInputElement>) => void;
  onStep: (name: string, direction: 1 | -1, caret: number) => [number, number] | null;
  placeholder?: string;
}

const getWidth = (text: string) => `${Math.max(1.5, text.replace(/[:.]/g, '').length + (text.match(/[:.]/g) || []).length * 0.6)}ch`;

const NumberInput: React.FC<NumberInputProps> = ({ label, name, value, onChange, onStep, placeholder }) => {
  const inputRef  = useRef<HTMLInputElement>(null);
  const selection = useRef<[number, number] | null>(null);
  const text      = value === undefined ? '' : String(value);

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
      ref={inputRef} type="text" autoComplete="off" className="number-input" style={{ width: getWidth(text || placeholder || '') }}
      aria-label={label} name={name} placeholder={placeholder}
      value={text} onChange={onChange} onKeyDown={onKeyDown} onFocus={(e) => e.target.select()}
    />
  );
};

export default NumberInput;
