import React, { useEffect, useState } from 'react';
import moment from 'moment';
import { useParams } from 'react-router-dom';
import { SharedCalendar } from '../../TYPES';
import api from '../../services/api';
import formatUtcOffset from '../../services/formatUtcOffset';
import getRhythmSettings from '../../services/getRhythmSettings';
import Timeline from '../../components/Calendar/Timeline';

const compareTimezones = (timezone: number, viewerTimezone: number) => {
  const minutes = Math.round((timezone - viewerTimezone) * 60);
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

  if (error) return <div className="content -no-frieze"><p className="error" role="alert">{error}</p></div>;
  if (!calendar) return null;

  const { formState, clickedCells, startDate, userTimezone } = calendar;
  const timezone       = formState.displayTimezone ? parseFloat(formState.displayTimezone.toString()) : userTimezone;
  const viewerTimezone = moment().utcOffset() / 60;
  const ifPadding      = !formState.hidePaddingHours && (parseInt(formState.paddingTop) > 0 || parseInt(formState.paddingBottom) > 0);

  const rowHeight      = Math.max(16, Math.min(24, Math.floor((window.innerHeight - 240) / 24)));

  return (
    <div className="content -no-frieze shared-calendar">
      <div className="sheet">
        <h1>Time slots</h1>
        {timezone !== viewerTimezone && <p>Times are in <b>{formatUtcOffset(timezone)}</b>, {compareTimezones(timezone, viewerTimezone)}</p>}
        <div className="toolbar">
          <span className="key -awake">available</span>
          {ifPadding && <span className="key -padding">less convenient</span>}
          <span className="key -asleep">not available</span>
        </div>
        <Timeline
          formState={formState} {...getRhythmSettings(formState)} startDate={startDate} userTimezone={userTimezone}
          now={new Date()} clickedCells={clickedCells} rowHeight={rowHeight}
        />
      </div>
    </div>
  );
};

export default SharedPage;
