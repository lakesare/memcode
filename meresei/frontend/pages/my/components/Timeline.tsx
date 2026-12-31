import React, { useMemo, useRef, useState } from 'react';
import moment from 'moment';
import { Cell, FormState } from '../../../TYPES';
import getSleepBlocks from '../../../services/getSleepBlocks';
import wakingTimeToFloat from '../../../components/Calendar/services/wakingTimeToFloat';

interface TimelineProps {
  formState: FormState;
  nOfHoursAwake: number;
  nOfHoursInDay: number;
  startDate: string;
  now: Date;
  clickedCells: Cell[];
  setClickedCells: React.Dispatch<React.SetStateAction<Cell[]>>;
}

const columnWidth = 54;
const rowHeight   = 24;
const hour        = 60 * 60 * 1000;

const clamp = (value: string, min: number, max: number, byDefault: number) => {
  const n = parseInt(value);
  return Number.isNaN(n) ? byDefault : Math.max(min, Math.min(max, n));
};

const Timeline: React.FC<TimelineProps> = ({ formState, nOfHoursAwake, nOfHoursInDay, startDate, now, clickedCells, setClickedCells }) => {
  const today    = moment(startDate);
  const nOfDays  = clamp(formState.daysToGenerate, 1, 366, 30);
  const fromHour = clamp(formState.hideMorningHours, 0, 23, 0);
  const toHour   = Math.max(fromHour, clamp(formState.hideEveningHours, 0, 23, 23));
  const nOfRows  = toHour - fromHour + 1;
  const height   = nOfRows * rowHeight;

  const typedTimezone = parseFloat(String(formState.displayTimezone));
  const timezoneShift = Number.isNaN(typedTimezone) ? 0 : typedTimezone - moment().utcOffset() / 60;

  const toShown = (time: number) => moment(time + timezoneShift * hour);
  const toHours = (time: number) => {
    const shown = toShown(time);
    return Math.round(shown.clone().startOf('day').diff(today, 'days', true)) * 24 + shown.hours() + shown.minutes() / 60;
  };

  const { blocks, wakeUps } = useMemo(() => {
    const firstWakeUp = today.clone()
      .add(formState.wakingDayOffset, 'days')
      .add(Math.round(wakingTimeToFloat(formState.wakingTime) * 60), 'minutes');
    const result = getSleepBlocks({
      firstWakeUp:   firstWakeUp.valueOf(),
      until:         today.clone().add(nOfDays + 2, 'days').valueOf(),
      nOfHoursAwake, nOfHoursInDay,
      paddingTop:    clamp(formState.paddingTop, 0, 24, 0),
      paddingBottom: clamp(formState.paddingBottom, 0, 24, 0),
      ifHidePadding: formState.hidePaddingHours
    });
    return {
      blocks:  result.blocks.map((block) => ({ ...block, from: toHours(block.from), to: toHours(block.to) })),
      wakeUps: result.wakeUps.map(toShown)
    };
  }, [formState, nOfHoursAwake, nOfHoursInDay, startDate]);

  const scrollerRef = useRef<HTMLDivElement>(null);
  const [ifScrolled, setIfScrolled] = useState(false);

  const slotOf = (day: number, inHour: number) => {
    const slot = day * 24 + inHour - Math.round(timezoneShift);
    return { dateSlotId: Math.floor(slot / 24), timeSlotId: ((slot % 24) + 24) % 24 };
  };
  const findMark = (day: number, inHour: number) => {
    const slot = slotOf(day, inHour);
    return clickedCells.find((cell) => cell.dateSlotId === slot.dateSlotId && cell.timeSlotId === slot.timeSlotId);
  };
  const toggle = (day: number, inHour: number) => {
    const existing = findMark(day, inHour);
    const middle   = day * 24 + inHour + 0.5;
    const ifFree   = blocks.some((block) => block.kind === 'awake' && block.from <= middle && block.to > middle);
    setClickedCells((cells) => existing ? cells.filter((cell) => cell !== existing) : [...cells, { ...slotOf(day, inHour), ifFree: !ifFree }]);
  };

  const nowHours = toHours(now.getTime());

  const renderDay = (day: number) => {
    const date   = today.clone().add(day, 'days');
    const start  = day * 24 + fromHour;
    const end    = start + nOfRows;
    const wakeUp = wakeUps.find((time) => time.isSame(date, 'day'));

    return (
      <div key={day} className="column">
        <div className={`date -${date.format('ddd')}`}>
          <span>{date.format('ddd')}</span>
          <b>{day === 0 ? 'Today' : date.format('MMM D')}</b>
          <span className="wake-up">{wakeUp ? wakeUp.format('HH:mm') : ''}</span>
        </div>
        <div className="hours" style={{ height }}>
          {blocks.filter((block) => block.to > start && block.from < end).map((block) => {
            const from = Math.max(block.from, start);
            const to   = Math.min(block.to, end);
            return <div key={`${block.from}-${block.kind}`} className={`block -${block.kind}`} style={{ top: (from - start) * rowHeight, height: (to - from) * rowHeight }}/>;
          })}
          {Array.from({ length: nOfRows }, (_, row) => {
            const mark = findMark(day, fromHour + row);
            const kind = !mark ? '' : mark.ifFree ? '-free' : '-busy';
            return <div key={row} className={`cell ${kind}`} style={{ top: row * rowHeight }} onClick={() => toggle(day, fromHour + row)}/>;
          })}
          {nowHours >= start && nowHours < end && <div className="now-line" style={{ top: (nowHours - start) * rowHeight }}/>}
        </div>
      </div>
    );
  };

  return (
    <div className="timeline-wrapper">
      <div className="timeline" ref={scrollerRef} onScroll={(e) => setIfScrolled(e.currentTarget.scrollLeft > columnWidth)}>
        <div className={`labels ${formState.shouldColorNightHours ? '-color-nights' : ''}`}>
          <div className="date"><span className="wake-up">wake up</span></div>
          {Array.from({ length: nOfRows }, (_, row) =>
            <div key={row} className={`label ${fromHour + row <= 6 ? '-night' : ''}`} style={{ height: rowHeight }}>{String(fromHour + row).padStart(2, '0')}:00</div>
          )}
        </div>
        <div className="columns" style={{ width: nOfDays * columnWidth }}>
          {Array.from({ length: nOfDays }, (_, day) => renderDay(day))}
        </div>
      </div>
      {ifScrolled && <button type="button" className="main-button back-to-today" onClick={() => scrollerRef.current?.scrollTo({ left: 0, behavior: 'smooth' })}>Today</button>}
    </div>
  );
};

export default Timeline;
