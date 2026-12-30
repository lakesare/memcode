import React, { useState } from 'react';
import moment, { Moment } from 'moment';
import { IconButton } from '@mui/material';
import { ChevronLeft, ChevronRight } from '@mui/icons-material';
import { WakeUp } from '../../../TYPES';
import Day from './Day';

interface MonthCalendarProps {
  wakeUps: WakeUp[];
  addNow: () => void;
  setDay: (day: Moment, wokeUpAts: Moment[]) => void;
}

const MonthCalendar: React.FC<MonthCalendarProps> = ({ wakeUps, addNow, setDay }) => {
  const [month, setMonth] = useState(() => moment().startOf('month'));
  const [hint, setHint] = useState<string | null>(null);

  const changeMonth = (n: number) => {
    setHint(null);
    setMonth(month.clone().add(n, 'month'));
  };

  const days = Array.from({ length: month.daysInMonth() }, (_, i) => month.clone().add(i, 'days'));

  const textOf = (day: Moment) =>
    wakeUps
      .map((wakeUp) => moment(wakeUp.wokeUpAt))
      .filter((time) => time.isSame(day, 'day'))
      .reverse()
      .map((time) => time.format('HH:mm'))
      .join(' ');

  return (
    <div className="month-calendar">
      <div className="month">
        <IconButton aria-label="Previous month" onClick={() => changeMonth(-1)}><ChevronLeft/></IconButton>
        <span className="name">{month.format('MMMM YYYY')}</span>
        <IconButton aria-label="Next month" disabled={month.isSame(moment(), 'month')} onClick={() => changeMonth(1)}><ChevronRight/></IconButton>
        <button type="button" className="green-button" onClick={addNow}>I woke up just now</button>
      </div>

      <div className="days">
        {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((weekday) => <div key={weekday} className={`weekday -${weekday}`}>{weekday}</div>)}
        {Array.from({ length: month.isoWeekday() - 1 }, (_, i) => <div key={`empty-${i}`}/>)}
        {days.map((day) =>
          day.isAfter(moment()) ?
            <div key={day.format()} className="day -future"><span className="number">{day.date()}</span></div> :
            <Day key={day.format()} day={day} savedText={textOf(day)} setDay={setDay} setHint={setHint}/>
        )}
      </div>

      <div className={`hint ${hint ? 'error' : ''}`} role={hint ? 'alert' : undefined}>
        {hint ? hint : 'Click a day and type when you woke up, like 07:30.'}
      </div>
    </div>
  );
};

export default MonthCalendar;
