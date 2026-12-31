import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import moment, { Moment } from 'moment';
import { FormState, WakeUp } from '../../../TYPES';
import analyzeWakeUps from '../../../services/analyzeWakeUps';
import getRhythmSettings from '../../../services/getRhythmSettings';
import { getChartLines } from '../../../services/getChartLines';
import DayLength from './DayLength';
import WakeUpInput from './WakeUpInput';

interface TrackerProps {
  formState: FormState;
  setFormState: React.Dispatch<React.SetStateAction<FormState>>;
  wakeUps: WakeUp[];
  error: string | null;
  setDay: (day: Moment, wokeUpAts: Moment[]) => void;
  startDate: string;
}

const cardWidth   = 66;
const chartHeight = 240;

const Tracker: React.FC<TrackerProps> = ({ formState, setFormState, wakeUps, error, setDay, startDate }) => {
  const { nOfHoursInDay } = getRhythmSettings(formState);
  const analysis = useMemo(() => analyzeWakeUps(wakeUps, nOfHoursInDay), [wakeUps, nOfHoursInDay]);
  const [problem, setProblem] = useState<string | null>(null);
  const [ifExplained, setIfExplained] = useState(false);

  const today          = moment(startDate);
  const daysSinceFirst = wakeUps.length > 0 ? today.diff(moment(wakeUps[wakeUps.length - 1].wokeUpAt).startOf('day'), 'days') : 0;
  const nOfDays        = Math.max(30, Math.min(400, daysSinceFirst + 1));
  const firstDay       = today.clone().subtract(nOfDays - 1, 'days');

  const rowRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (rowRef.current) rowRef.current.scrollLeft = rowRef.current.scrollWidth;
  }, [nOfDays]);

  const renderLine = () => {
    if (!ifExplained || !analysis) return null;
    const x = (day: number) => (day + 0.5) * cardWidth;
    const y = (inHour: number) => 8 + inHour / 24 * (chartHeight - 16);
    const path = analysis.trends
      .flatMap((trend) => getChartLines(trend, analysis.cycleLength, firstDay))
      .map((line) => 'M' + line.map((point) => `${x(point.day).toFixed(1)} ${y(point.hour).toFixed(1)}`).join('L'))
      .join('');
    return (
      <svg className="regression" width={nOfDays * cardWidth} height={chartHeight} role="img" aria-label="Your wake-ups with the linear regression">
        {[0, 12, 24].map((inHour) => <line key={inHour} x1="0" x2={nOfDays * cardWidth} y1={y(inHour)} y2={y(inHour)}/>)}
        {[0, 12, 24].map((inHour) => <text key={inHour} x={nOfDays * cardWidth - 4} y={y(inHour) + (inHour === 0 ? 15 : -6)} textAnchor="end">{String(inHour).padStart(2, '0')}:00</text>)}
        <path d={path}/>
        {wakeUps.map((wakeUp) => {
          const time = moment(wakeUp.wokeUpAt);
          const day  = Math.round(time.clone().startOf('day').diff(firstDay, 'days', true));
          return <circle key={wakeUp.id} cx={x(day)} cy={y(time.hours() + time.minutes() / 60)} r="5"/>;
        })}
      </svg>
    );
  };

  return (
    <section className="tracker">
      <h2>When I woke up</h2>
      <DayLength formState={formState} setFormState={setFormState} nOfWakeUps={wakeUps.length} analysis={analysis} ifExplained={ifExplained} setIfExplained={setIfExplained}/>

      {(problem || error) && <p className="error" role="alert">{problem ? problem : error}</p>}

      <div className="row" ref={rowRef}>
        <div className="cards">
          {Array.from({ length: nOfDays }, (_, i) => {
            const day = firstDay.clone().add(i, 'days');
            return (
              <label key={i} className={`card -${day.format('ddd')} ${i === nOfDays - 1 ? '-today' : ''}`}>
                <span className="weekday">{day.format('ddd')}</span>
                <b>{i === nOfDays - 1 ? 'Today' : day.format('MMM D')}</b>
                <WakeUpInput day={day} wakeUps={wakeUps} setDay={setDay} setProblem={setProblem}/>
              </label>
            );
          })}
        </div>
        {renderLine()}
      </div>
    </section>
  );
};

export default Tracker;
