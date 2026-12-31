import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import moment, { Moment } from 'moment';
import { WakeUp } from '../../../TYPES';
import parseTimes from '../../../services/parseTimes';
import stepTime from '../../../services/stepTime';

interface WakeUpInputProps {
  day: Moment;
  wakeUps: WakeUp[];
  setDay: (day: Moment, wokeUpAts: Moment[]) => void;
  setProblem: (problem: string | null) => void;
}

const WakeUpInput: React.FC<WakeUpInputProps> = ({ day, wakeUps, setDay, setProblem }) => {
  const savedText = wakeUps
    .map((wakeUp) => moment(wakeUp.wokeUpAt))
    .filter((time) => time.isSame(day, 'day'))
    .sort((a, b) => a.valueOf() - b.valueOf())
    .map((time) => time.format('HH:mm'))
    .join(' ');

  const [text, setText] = useState(savedText);
  const [ifInvalid, setIfInvalid] = useState(false);

  useEffect(() => {
    setText(savedText);
    setIfInvalid(false);
  }, [savedText]);

  const inputRef  = useRef<HTMLInputElement>(null);
  const selection = useRef<[number, number] | null>(null);
  useLayoutEffect(() => {
    if (selection.current) inputRef.current?.setSelectionRange(...selection.current);
    selection.current = null;
  }, [text]);

  const save = () => {
    const times = parseTimes(text, day);
    const problem =
      !times ? 'Write the time like 07:30' :
      times.some((time) => time.isAfter(moment())) ? 'This time is in the future' :
      null;
    if (problem || ifInvalid) setProblem(problem);
    setIfInvalid(problem !== null);
    if (!times || problem) return;

    const newText = times.map((time) => time.format('HH:mm')).join(' ');
    setText(newText);
    if (newText !== savedText) setDay(day, times);
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    const inputs = [...document.querySelectorAll<HTMLInputElement>('.tracker .wake-up-input')];
    const index  = inputs.indexOf(event.currentTarget);

    if (event.key === 'Enter') {
      inputs[index + 1] ? inputs[index + 1].focus() : event.currentTarget.blur();
    } else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      event.preventDefault();
      const dayBefore = inputs.slice(0, index).reverse().find((input) => /^\d{2}:\d{2}$/.test(input.value));
      const stepped   = text === '' ?
        { text: dayBefore ? dayBefore.value : '08:00', selection: [0, 2] as [number, number] } :
        stepTime(text, event.currentTarget.selectionStart || 0, event.key === 'ArrowUp' ? 1 : -1);
      if (!stepped) return;
      selection.current = stepped.selection;
      setText(stepped.text);
    }
  };

  return (
    <input
      ref={inputRef} type="text" autoComplete="off" placeholder="00:00" title={text}
      className={`wake-up-input ${text ? '-filled' : ''} ${ifInvalid ? '-invalid' : ''}`}
      aria-label={`Wake-up time on ${day.format('MMMM D')}`} aria-invalid={ifInvalid}
      value={text} onChange={(e) => setText(e.target.value)}
      onFocus={(e) => e.target.select()} onBlur={save} onKeyDown={onKeyDown}
    />
  );
};

export default WakeUpInput;
