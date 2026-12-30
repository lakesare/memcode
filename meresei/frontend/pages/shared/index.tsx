import React, { useEffect, useState } from 'react';
import moment from 'moment';
import { useParams } from 'react-router-dom';
import { AccessTime } from '@mui/icons-material';
import { SharedCalendar } from '../../TYPES';
import api from '../../services/api';
import formatUtcOffset from '../../services/formatUtcOffset';
import Calendar from '../../components/Calendar';

const compareTimezones = (timezone: number, viewerTimezone: number) => {
  const minutes = Math.round((timezone - viewerTimezone) * 60);
  if (minutes === 0) return 'same as yours';
  const h      = Math.floor(Math.abs(minutes) / 60);
  const min    = Math.abs(minutes) % 60;
  const amount = [h > 0 ? `${h}h` : '', min > 0 ? `${min}min` : ''].filter(Boolean).join(' ');
  return `${amount} ${minutes > 0 ? 'ahead of' : 'behind'} you`;
};

const SharedPage: React.FC = () => {
  const { id } = useParams();
  const [calendar, setCalendar] = useState<SharedCalendar | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let ifStale = false;
    setCalendar(null);
    setError(null);
    api.post('SharedCalendarApi.get', { id })
      .then((payload) => { if (!ifStale) setCalendar(payload.calendar); })
      .catch((e) => { if (!ifStale) setError(e.message); });
    return () => { ifStale = true; };
  }, [id]);

  if (error) return <div className="container"><div className="error" role="alert">{error}</div></div>;
  if (!calendar) return null;

  const { formState, clickedCells, startDate, userTimezone } = calendar;
  const timezone       = formState.displayTimezone ? parseFloat(formState.displayTimezone.toString()) : userTimezone;
  const viewerTimezone = moment().utcOffset() / 60;
  const ifPadding      = !formState.hidePaddingHours && (parseInt(formState.paddingTop) > 0 || parseInt(formState.paddingBottom) > 0);

  return (
    <div className="container shared-calendar-page">
      <section className="shared-calendar">
        <div className="title">
          <h2>When I'm available</h2>
          <div className="timezone">
            <AccessTime fontSize="inherit"/>
            <span>Times are in <b>{formatUtcOffset(timezone)}</b>, {compareTimezones(timezone, viewerTimezone)}</span>
          </div>
        </div>
        <ul className="colors">
          <li className="-awake">available</li>
          {ifPadding && <li className="-padding">just woke up or going to sleep</li>}
          <li className="-busy">not available</li>
        </ul>
      </section>
      <Calendar formState={formState} userTimezone={userTimezone} startDate={startDate} clickedCells={clickedCells}/>
    </div>
  );
};

export default SharedPage;
