import React, { useMemo } from 'react';
import moment, { Moment } from 'moment';
import { Link } from 'react-router-dom';
import { FormState, WakeUp } from '../../../TYPES';
import analyzeWakeUps from '../../../services/analyzeWakeUps';
import formatDuration from '../../../services/formatDuration';
import getExampleWakeUps from '../../../services/exampleWakeUps';
import getRhythmSettings from '../../../services/getRhythmSettings';
import MonthCalendar from './MonthCalendar';
import RhythmChart from './RhythmChart';
import Steps from './Steps';

interface RhythmProps {
  formState: FormState;
  setFormState: React.Dispatch<React.SetStateAction<FormState>>;
  wakeUps: WakeUp[];
  error: string | null;
  setDay: (day: Moment, wokeUpAts: Moment[]) => void;
}

const formatWakeUp = (date: Date) => moment(date).format('MMM D');
const formatTime   = (date: Date) => moment(date).format('HH:mm');

const Rhythm: React.FC<RhythmProps> = ({ formState, setFormState, wakeUps, error, setDay }) => {
  const { nOfHoursInDay, nOfHoursAwake } = getRhythmSettings(formState);
  const analysis = useMemo(() => analyzeWakeUps(wakeUps, nOfHoursInDay), [wakeUps, nOfHoursInDay]);

  const example         = useMemo(getExampleWakeUps, []);
  const exampleAnalysis = useMemo(() => analyzeWakeUps(example, 25), [example]);

  const shown         = analysis ? wakeUps : example;
  const shownAnalysis = analysis ? analysis : exampleAnalysis;
  if (!shownAnalysis) return null;

  const { cycleLength, longest, trends } = shownAnalysis;
  const nOfHoursApart = moment(longest.to).diff(longest.from, 'hours', true);
  const shift         = cycleLength - 24;

  return <>
    <section className="log">
      <div className="log-calendar">
        <h2>Wake-ups</h2>
        {error && <div className="error" role="alert">{error}</div>}
        <MonthCalendar wakeUps={wakeUps} setDay={setDay}/>
      </div>
      <Steps formState={formState} setFormState={setFormState} nOfWakeUps={wakeUps.length} analysis={analysis}/>
    </section>

    <section className="rhythm">
      <h2>{analysis ? `Why ${formatDuration(cycleLength)}?` : 'What you will see after a month'}</h2>
      <p className="legend">
        {!analysis && <><b>This is an example.</b> </>}
        <span><i className="key -wake-up"/> {analysis ? 'you woke up' : 'woke up'}</span>
        <span><i className="key -night"/> {analysis ? 'your nights' : 'nights'}</span>
        <span><i className="key -regression"/> linear regression</span>
        <span><i className="key -regression -forecast"/> the next days</span>
      </p>

      <RhythmChart wakeUps={shown} trends={trends} cycleLength={cycleLength} nOfHoursAsleep={Math.max(4, Math.min(cycleLength - nOfHoursAwake, 16))}/>

      <div className="explanation">
        <p>
          On <b>{formatWakeUp(longest.from)}</b> {analysis ? 'you' : 'this person'} woke up at <b>{formatTime(longest.from)}</b>, and on <b>{formatWakeUp(longest.to)}</b> at <b>{formatTime(longest.to)}</b>. That is {formatDuration(nOfHoursApart)} apart.
        </p>
        <p>
          {longest.nOfDays} days and nights passed in between. So one of them takes {formatDuration(nOfHoursApart)} / {longest.nOfDays} = <b>{formatDuration(nOfHoursApart / longest.nOfDays)}</b>.
        </p>
        <p>
          The line does the same with all {shown.length} wake-ups together, so one odd night can't spoil it. It says <b>{formatDuration(cycleLength)}</b>
          {cycleLength < 36 && Math.abs(shift) > 1 / 12 ? `: every day starts ${formatDuration(shift)} ${shift > 0 ? 'later' : 'earlier'}.` : '.'}
        </p>
      </div>
      {shownAnalysis.ifHasLongGaps && <p className="note">After more than a week without wake-ups the line starts over, because nobody can tell how many of your days fit in there.</p>}
      <p className="note"><Link to="/cure">Read the whole method</Link></p>
    </section>
  </>;
};

export default Rhythm;
