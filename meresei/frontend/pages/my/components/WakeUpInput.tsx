import React, { useEffect, useState } from 'react';
import moment, { Moment } from 'moment';
import { WakeUp } from '../../../TYPES';
import parseTimes from '../../../services/parseTimes';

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
    if (event.key !== 'Enter') return;
    const inputs = [...document.querySelectorAll<HTMLInputElement>('.tracker .wake-up-input')];
    const index  = inputs.indexOf(event.currentTarget);
    index > -1 && inputs[index + 1] ? inputs[index + 1].focus() : event.currentTarget.blur();
  };

  return (
    <input
      type="text" autoComplete="off" placeholder="00:00" title={text}
      className={`wake-up-input ${text ? '-filled' : ''} ${ifInvalid ? '-invalid' : ''}`}
      aria-label={`Wake-up time on ${day.format('MMMM D')}`} aria-invalid={ifInvalid}
      value={text} onChange={(e) => setText(e.target.value)}
      onFocus={(e) => e.target.select()} onBlur={save} onKeyDown={onKeyDown}
    />
  );
};

export default WakeUpInput;
