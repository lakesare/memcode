import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import moment, { Moment } from 'moment';
import { Cell, FormState } from '../../TYPES';
import getSleepBlocks from '../../services/getSleepBlocks';
import wakingTimeToFloat from './services/wakingTimeToFloat';

interface TimelineProps {
  formState: FormState;
  nOfHoursAwake: number;
  nOfHoursInDay: number;
  startDate: string;
  userTimezone: number;
  now: Date;
  clickedCells: Cell[];
  setClickedCells?: React.Dispatch<React.SetStateAction<Cell[]>>;
  showMore?: { label: string, onClick: () => void };
  rowHeight?: number;
}

const columnWidth = 54;
const labelsWidth = 66;
const hour        = 60 * 60 * 1000;

const clamp = (value: string, min: number, max: number, byDefault: number) => {
  const n = parseInt(value);
  return Number.isNaN(n) ? byDefault : Math.max(min, Math.min(max, n));
};

const Timeline: React.FC<TimelineProps> = ({ formState, nOfHoursAwake, nOfHoursInDay, startDate, userTimezone, now, clickedCells, setClickedCells, showMore, rowHeight = 24 }) => {
  const ifEditable = setClickedCells !== undefined;

  const today    = moment(startDate);
  const nOfDays  = clamp(formState.daysToGenerate, 1, 366, 30);
  const fromHour = clamp(formState.hideMorningHours, 0, 23, 0);
  const toHour   = Math.max(fromHour, clamp(formState.hideEveningHours, 0, 23, 23));
  const nOfRows  = toHour - fromHour + 1;
  const height   = nOfRows * rowHeight;

  const typedTimezone = parseFloat(String(formState.displayTimezone));
  const shownTimezone = Number.isNaN(typedTimezone) ? userTimezone : typedTimezone;
  const timezoneShift = shownTimezone - userTimezone;

  const toShown = (time: number) => moment(time + timezoneShift * hour);
  const toHours = (shown: Moment) => {
    return Math.round(shown.clone().startOf('day').diff(today, 'days', true)) * 24 + shown.hours() + shown.minutes() / 60;
  };

  const blocks = useMemo(() => {
    const firstWakeUp = today.clone()
      .add(formState.wakingDayOffset, 'days')
      .add(Math.round(wakingTimeToFloat(formState.wakingTime) * 60), 'minutes');
    return getSleepBlocks({
      firstWakeUp:   firstWakeUp.valueOf(),
      until:         today.clone().add(nOfDays + 2, 'days').valueOf(),
      nOfHoursAwake, nOfHoursInDay,
      paddingTop:    clamp(formState.paddingTop, 0, 24, 0),
      paddingBottom: clamp(formState.paddingBottom, 0, 24, 0),
      ifHidePadding: formState.hidePaddingHours
    }).map((block) => ({ ...block, from: toHours(toShown(block.from)), to: toHours(toShown(block.to)) }));
  }, [formState, nOfHoursAwake, nOfHoursInDay, startDate]);

  const scrollerRef = useRef<HTMLDivElement>(null);
  const [ifAtEnd, setIfAtEnd] = useState(false);

  const onScroll = (event: React.UIEvent<HTMLDivElement>) => {
    const { scrollLeft, clientWidth, scrollWidth } = event.currentTarget;
    setIfAtEnd(scrollLeft + clientWidth > scrollWidth - columnWidth);
  };

  const shownNOfDays = useRef(nOfDays);
  useLayoutEffect(() => {
    const scroller = scrollerRef.current;
    if (scroller && nOfDays > shownNOfDays.current) {
      scroller.scrollBy({ left: scroller.clientWidth - labelsWidth - columnWidth, behavior: 'smooth' });
    }
    shownNOfDays.current = nOfDays;
  }, [nOfDays]);

  const slotOf = (day: number, inHour: number) => {
    const slot = day * 24 + inHour - Math.round(timezoneShift);
    return { dateSlotId: Math.floor(slot / 24), timeSlotId: ((slot % 24) + 24) % 24 };
  };
  const findMark = (day: number, inHour: number) => {
    const slot = slotOf(day, inHour);
    return clickedCells.find((cell) => cell.dateSlotId === slot.dateSlotId && cell.timeSlotId === slot.timeSlotId);
  };
  const ifAwakeAt = (day: number, inHour: number) => {
    const middle = day * 24 + inHour + 0.5;
    return blocks.some((block) => block.kind === 'awake' && block.from <= middle && block.to > middle);
  };
  const toggle = (day: number, inHour: number) => {
    if (!setClickedCells) return;
    const existing = findMark(day, inHour);
    const ifFree   = ifAwakeAt(day, inHour);
    setClickedCells((cells) => existing ? cells.filter((cell) => cell !== existing) : [...cells, { ...slotOf(day, inHour), ifFree: !ifFree }]);
  };

  const nowHours = toHours(moment(now.getTime() + shownTimezone * hour - moment().utcOffset() * 60 * 1000));

  const renderDay = (day: number) => {
    const date   = today.clone().add(day, 'days');
    const start  = day * 24 + fromHour;
    const end    = start + nOfRows;

    return (
      <div key={day} className="column">
        <div className={`date -${date.format('ddd')}`}>
          <span>{date.format('ddd')}</span>
          <b>{ifEditable && day === 0 ? 'Today' : date.format('MMM D')}</b>
        </div>
        <div className="hours" style={{ height }}>
          {blocks.filter((block) => block.to > start && block.from < end).map((block) => {
            const from = Math.max(block.from, start);
            const to   = Math.min(block.to, end);
            return <div key={`${block.from}-${block.kind}`} className={`block -${block.kind}`} style={{ top: (from - start) * rowHeight, height: (to - from) * rowHeight }}/>;
          })}
          {Array.from({ length: nOfRows }, (_, row) => {
            const mark = findMark(day, fromHour + row);
            const kind = !mark ? '' : (mark.ifFree === undefined ? !ifAwakeAt(day, fromHour + row) : mark.ifFree) ? '-free' : '-busy';
            return <div key={row} className={`cell ${kind}`} style={{ top: row * rowHeight, height: rowHeight }} onClick={() => toggle(day, fromHour + row)}/>;
          })}
          {ifEditable && nowHours >= start && nowHours < end && <div className="now-line" style={{ top: (nowHours - start) * rowHeight }}/>}
        </div>
      </div>
    );
  };

  return (
    <div className={`timeline-wrapper ${ifEditable ? '' : '-read-only'}`} style={{ '--row': `${rowHeight}px` } as React.CSSProperties}>
      <div className="timeline" ref={scrollerRef} onScroll={onScroll}>
        <div className={`labels ${formState.shouldColorNightHours ? '-color-nights' : ''}`}>
          <div className="date"/>
          {Array.from({ length: nOfRows }, (_, row) =>
            <div key={row} className={`label ${fromHour + row <= 6 ? '-night' : ''}`} style={{ height: rowHeight, lineHeight: `${rowHeight}px` }}>{String(fromHour + row).padStart(2, '0')}:00</div>
          )}
        </div>
        <div className="columns" style={{ width: nOfDays * columnWidth }}>
          {Array.from({ length: nOfDays }, (_, day) => renderDay(day))}
        </div>
      </div>
      {ifAtEnd && showMore && <button type="button" className="main-button show-more" onClick={showMore.onClick}>{showMore.label}</button>}
    </div>
  );
};

export default Timeline;
