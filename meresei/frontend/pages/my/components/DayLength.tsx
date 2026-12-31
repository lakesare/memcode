import React from 'react';
import moment from 'moment';
import { Link } from 'react-router-dom';
import formatDuration from '../../../services/formatDuration';

interface Analysis {
  cycleLength: number;
  margin: number;
  longest: { from: Date, to: Date, nOfDays: number };
}

interface DayLengthProps {
  nOfWakeUps: number;
  analysis: Analysis | null;
  ifExplained: boolean;
  setIfExplained: (ifExplained: boolean) => void;
}

const DayLength: React.FC<DayLengthProps> = ({ nOfWakeUps, analysis, ifExplained, setIfExplained }) => {
  if (!analysis) {
    return (
      <p className="day-length">
        Not sure how long your day is? Sleep without an alarm and write down when you woke up. After a few days you will see the analysis of your circadian rhythm.
      </p>
    );
  }

  const found  = formatDuration(analysis.cycleLength);
  const margin = analysis.margin > 3 ? 'but this is only a first guess' : `give or take ${formatDuration(analysis.margin)}`;

  const { from, to, nOfDays } = analysis.longest;
  const apart = moment(to).diff(from, 'hours', true);
  const format = (date: Date) => moment(date).format('MMM D, HH:mm');

  return <>
    <p className="day-length">
      By your {nOfWakeUps} wake-ups, your day is <b>{found}</b> long, {margin}.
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
