import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import moment, { Moment } from 'moment';
import { FormState, WakeUp } from '../../../TYPES';
import analyzeWakeUps from '../../../services/analyzeWakeUps';
import getRhythmSettings from '../../../services/getRhythmSettings';
import { getChartLines } from '../../../services/getChartLines';
import DayLength from './DayLength';
import Introduction from './Introduction';
import WakeUpInput from './WakeUpInput';

interface TrackerProps {
  formState: FormState;
  wakeUps: WakeUp[];
  error: string | null;
  setDay: (day: Moment, wokeUpAts: Moment[]) => void;
  startDate: string;
}

const cardWidth = 66;
const rowHeight = 17;

const nOfEmptyDays = 3;
const maxNOfDays   = 400;

const Tracker: React.FC<TrackerProps> = ({ formState, wakeUps, error, setDay, startDate }) => {
  const { nOfHoursInDay } = getRhythmSettings(formState);
  const analysis = useMemo(() => analyzeWakeUps(wakeUps, nOfHoursInDay), [wakeUps, nOfHoursInDay]);
  const [problem, setProblem] = useState<string | null>(null);

  const today          = moment(startDate);
  const daysSinceFirst = wakeUps.length > 0 ? today.diff(moment(wakeUps[wakeUps.length - 1].wokeUpAt).startOf('day'), 'days') : -1;
  const nOfDays        = Math.max(nOfEmptyDays, Math.min(maxNOfDays, daysSinceFirst + 1 + nOfEmptyDays));
  const firstDay       = today.clone().subtract(nOfDays - 1, 'days');

  const rowRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (rowRef.current) rowRef.current.scrollLeft = rowRef.current.scrollWidth;
  }, []);

  const renderGraph = () => {
    const x = (day: number) => (day + 0.5) * cardWidth;
    const y = (inHour: number) => inHour * rowHeight;
    const path = (analysis ? analysis.trends : [])
      .flatMap((trend) => getChartLines(trend, analysis!.cycleLength, firstDay))
      .map((line) => 'M' + line.map((point) => `${x(point.day).toFixed(1)} ${y(point.hour).toFixed(1)}`).join('L'))
      .join('');
    return (
      <svg className="graph" width={nOfDays * cardWidth} height={24 * rowHeight} role="img" aria-label="Your wake-ups with the linear regression">
        {Array.from({ length: 24 }, (_, inHour) => <line key={`hour-${inHour}`} x1="0" x2={nOfDays * cardWidth} y1={y(inHour)} y2={y(inHour)}/>)}
        {Array.from({ length: nOfDays }, (_, day) => <line key={`day-${day}`} className="between-days" x1={day * cardWidth} x2={day * cardWidth} y1="0" y2={24 * rowHeight}/>)}
        <path d={path}/>
        {wakeUps.map((wakeUp) => {
          const time = moment(wakeUp.wokeUpAt);
          const day  = Math.round(time.clone().startOf('day').diff(firstDay, 'days', true));
          return <circle key={wakeUp.id} cx={x(day)} cy={y(time.hours() + time.minutes() / 60)} r="4.5"/>;
        })}
      </svg>
    );
  };

  return (
    <section className="tracker">
      {!analysis && <Introduction/>}
      {(problem || error) && <p className="error" role="alert">{problem ? problem : error}</p>}

      <div className="timeline-wrapper">
        <div className="row" ref={rowRef}>
          <div className="hour-labels" style={{ lineHeight: `${rowHeight}px` }}>
            <div className="corner"/>
            {Array.from({ length: 24 }, (_, inHour) => <div key={inHour}>{String(inHour).padStart(2, '0')}:00</div>)}
          </div>
          <div>
            <div className="cards">
              {Array.from({ length: nOfDays }, (_, i) => {
                const day = firstDay.clone().add(i, 'days');
                return (
                  <label key={day.format('YYYY-MM-DD')} className={`card -${day.format('ddd')} ${i === nOfDays - 1 ? '-today' : ''}`}>
                    <span className="weekday">{day.format('ddd')}</span>
                    <b>{i === nOfDays - 1 ? 'Today' : day.format('MMM D')}</b>
                    <WakeUpInput day={day} wakeUps={wakeUps} setDay={setDay} setProblem={setProblem}/>
                  </label>
                );
              })}
            </div>
            {renderGraph()}
          </div>
        </div>
      </div>

      {analysis && <DayLength analysis={analysis}/>}
    </section>
  );
};

export default Tracker;
