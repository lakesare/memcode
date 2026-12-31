import React, { useEffect, useState } from 'react';
import moment, { Moment } from 'moment';
import parseTimes from '../../../services/parseTimes';

interface DayProps {
  day: Moment;
  savedText: string;
  setDay: (day: Moment, wokeUpAts: Moment[]) => void;
  setHint: (hint: string | null) => void;
}

const Day: React.FC<DayProps> = ({ day, savedText, setDay, setHint }) => {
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
    if (problem || ifInvalid) setHint(problem);
    setIfInvalid(problem !== null);
    if (!times || problem) return;

    const newText = times.map((time) => time.format('HH:mm')).join(' ');
    setText(newText);
    if (newText !== savedText) setDay(day, times);
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== 'Enter') return;
    const inputs = [...document.querySelectorAll<HTMLInputElement>('.month-calendar .day input')];
    const nextInput = inputs[inputs.indexOf(event.currentTarget) + 1];
    nextInput ? nextInput.focus() : event.currentTarget.blur();
  };

  const ifToday = day.isSame(moment(), 'day');

  return (
    <label className={`day ${ifToday ? '-today' : ''} ${text ? '-filled' : ''} ${ifInvalid ? '-invalid' : ''}`}>
      <span className="number">{day.date()}</span>
      <input
        type="text" autoComplete="off" placeholder="00:00"
        aria-label={`Wake-up time on ${day.format('MMMM D')}`} aria-invalid={ifInvalid}
        value={text} onChange={(e) => setText(e.target.value)}
        onFocus={(e) => e.target.select()} onBlur={save} onKeyDown={onKeyDown}
      />
    </label>
  );
};

export default Day;
