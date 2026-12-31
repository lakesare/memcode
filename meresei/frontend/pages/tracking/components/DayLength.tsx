import React, { useState } from 'react';
import moment from 'moment';
import { Link } from 'react-router-dom';
import formatDuration from '../../../services/formatDuration';

interface Analysis {
  cycleLength: number;
  margin: number;
  longest: { from: Date, to: Date, nOfDays: number };
}

interface DayLengthProps {
  analysis: Analysis;
}

const DayLength: React.FC<DayLengthProps> = ({ analysis }) => {
  const [ifExplained, setIfExplained] = useState(false);

  const found  = formatDuration(analysis.cycleLength);
  const margin = analysis.margin > 3 ? 'but this is only a first guess' : `give or take ${formatDuration(analysis.margin)}`;

  const { from, to, nOfDays } = analysis.longest;
  const apart = moment(to).diff(from, 'hours', true);
  const format = (date: Date) => moment(date).format('MMM D, HH:mm');

  return <>
    <p className="day-length">
      Your day is <b>{found}</b> long, {margin}.
      <button type="button" className="text-button" aria-expanded={ifExplained} onClick={() => setIfExplained(!ifExplained)}>{ifExplained ? 'Hide' : 'Explanation'}</button>
    </p>
    {
      ifExplained &&
      <p className="how">
        From {format(from)} to {format(to)} there are {formatDuration(apart)}, and {nOfDays} of your days fit in: {formatDuration(apart)} / {nOfDays} = <b>{formatDuration(apart / nOfDays)}</b>.
        {' '}The line in the table is a linear regression, it does this with all your wake-ups at once. <Link to="/cure">Read more</Link>
      </p>
    }
  </>;
};

export default DayLength;
