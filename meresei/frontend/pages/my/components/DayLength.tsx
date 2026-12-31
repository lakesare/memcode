import React from 'react';
import moment from 'moment';
import { Link } from 'react-router-dom';
import { FormState } from '../../../TYPES';
import formatDuration from '../../../services/formatDuration';
import nOfHoursInDayToFloat from '../../../components/Calendar/services/nOfHoursInDayToFloat';

interface Analysis {
  cycleLength: number;
  margin: number;
  longest: { from: Date, to: Date, nOfDays: number };
}

interface DayLengthProps {
  formState: FormState;
  setFormState: React.Dispatch<React.SetStateAction<FormState>>;
  nOfWakeUps: number;
  analysis: Analysis | null;
  ifExplained: boolean;
  setIfExplained: (ifExplained: boolean) => void;
}

const DayLength: React.FC<DayLengthProps> = ({ formState, setFormState, nOfWakeUps, analysis, ifExplained, setIfExplained }) => {
  if (!analysis) {
    return (
      <p className="day-length">
        Not sure how long your day is? Sleep without an alarm and write down when you woke up. After a few days you will see the analysis of your circadian rhythm.
      </p>
    );
  }

  const minutesFound = Math.round(analysis.cycleLength * 60);
  const minutesUsed  = Math.round(nOfHoursInDayToFloat(formState.nOfHoursInDay, formState.nOfMinutesInDay) * 60);
  const ifSame       = Math.abs(minutesFound - minutesUsed) <= 5;
  const found        = formatDuration(analysis.cycleLength);
  const margin       = analysis.margin > 3 ? 'but this is only a first guess' : `give or take ${formatDuration(analysis.margin)}`;

  const useFound = () => setFormState((prevState) => ({
    ...prevState,
    nOfHoursInDay:   String(Math.floor(minutesFound / 60)),
    nOfMinutesInDay: String(minutesFound % 60).padStart(2, '0')
  }));

  const { from, to, nOfDays } = analysis.longest;
  const apart = moment(to).diff(from, 'hours', true);
  const format = (date: Date) => moment(date).format('MMM D, HH:mm');

  return <>
    <p className="day-length">
      By your {nOfWakeUps} wake-ups, your day is <b>{found}</b> long, {margin}.
      {!ifSame && <button type="button" className="main-button" onClick={useFound}>Use it in the calendar</button>}
      <button type="button" className="text-button" aria-expanded={ifExplained} onClick={() => setIfExplained(!ifExplained)}>{ifExplained ? 'Hide the line' : 'How do you know?'}</button>
    </p>
    {
      ifExplained &&
      <p className="how">
        From {format(from)} to {format(to)} there are {formatDuration(apart)}, and {nOfDays} of your days fit in: {formatDuration(apart)} / {nOfDays} = <b>{formatDuration(apart / nOfDays)}</b>.
        {' '}The line is a linear regression, it does this with all your wake-ups at once. <Link to="/cure">Read more</Link>
      </p>
    }
  </>;
};

export default DayLength;
