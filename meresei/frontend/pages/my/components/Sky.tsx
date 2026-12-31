import React from 'react';
import moment from 'moment';
import { Link, useLocation } from 'react-router-dom';
import { PersonalTime, Phase } from '../../../TYPES';
import { Stars, Fields } from '../../../components/Scenery';
import useIfSkyIsOpen from '../../../hooks/useIfSkyIsOpen';
import SunButton from './SunButton';

interface SkyProps {
  phase: Phase;
  personalTime: PersonalTime | null;
  ifReady: boolean;
  addNow: () => void;
}

const onArc = (progress: number) => ({
  left: `${50 - 50 * Math.cos(Math.PI * progress)}%`,
  top:  `${100 - 100 * Math.sin(Math.PI * progress)}%`
});

const formatTime = (date: Date) => moment(date).format('HH:mm');

const renderDuration = (hours: number) => {
  const minutes = Math.round(hours * 60);
  const h       = Math.floor(minutes / 60);
  return (
    <h1>
      {h > 0 && <span className="part">{h}<small>h</small></span>}
      <span className="part">{h > 0 ? String(minutes % 60).padStart(2, '0') : minutes}<small>min</small></span>
    </h1>
  );
};

const Sky: React.FC<SkyProps> = ({ phase, personalTime, ifReady, addNow }) => {
  const time = personalTime;
  const { pathname } = useLocation();
  const [ifOpen, setIfOpen] = useIfSkyIsOpen(ifReady && !time);

  const addFirst = () => {
    setIfOpen(true);
    addNow();
  };

  const renderText = () => {
    if (!ifReady) {
      return null;
    } else if (!time) {
      return <>
        <div className="title">Your sun hasn't risen yet</div>
        <h1 className="question">When did you wake up?</h1>
        <button type="button" className="sky-button -main" onClick={addFirst}>Just now</button>
        {pathname === '/tracking' ? <p>Or type it below.</p> : <p>Or type it in <Link to="/tracking">Tracking</Link>.</p>}
      </>;
    } else if (time.ifAwake) {
      const ifLongAwake = time.hoursIntoDay > 6;
      return <>
        {renderDuration(time.hoursLeft)}
        <p>{time.hoursLeft < 1 ? 'left. Get ready for bed, even if it’s light outside.' : 'until you go to sleep'}</p>
        {time.ifPredicted && <p className="guess">if you kept to your rhythm</p>}
        {(time.ifPredicted || ifLongAwake) && <button type="button" className={`sky-button ${time.ifPredicted ? '-main' : ''}`} onClick={addNow}>I woke up just now</button>}
      </>;
    } else {
      const ifMayGetUp = time.progress > 0.8;
      return <>
        {renderDuration(time.hoursLeft)}
        <p>{ifMayGetUp ? 'of sleep left. If you feel rested, get up.' : 'of sleep left. Go back to sleep.'}</p>
        {time.ifPredicted && <p className="guess">if you kept to your rhythm</p>}
        <button type="button" className={`sky-button ${ifMayGetUp ? '-main' : ''}`} onClick={addNow}>I woke up just now</button>
      </>;
    }
  };

  const nOfHours = time ? moment(time.ifAwake ? time.sleepAt : time.wakeUpAt).diff(time.ifAwake ? time.wokeUpAt : time.sleepAt, 'hours', true) : 16;
  const hourDots = Array.from({ length: Math.ceil(nOfHours) + 1 }, (_, i) => Math.min(1, i / nOfHours));
  const progress = time ? time.progress : 0;

  return (
    <section className={`sky ${ifOpen ? '' : '-closed'}`}>
      <Stars/>

      <div className="arc">
        {hourDots.map((dot) => <span key={dot} className={`hour ${dot <= progress ? '-passed' : ''}`} style={onArc(dot)}/>)}
        {ifReady && <SunButton phase={phase} progress={progress} ifOpen={ifOpen} toggle={() => setIfOpen(!ifOpen)}/>}
      </div>

      <Fields/>

      <div className="now">{renderText()}</div>

      {
        ifReady && time &&
        <div className="ends">
          <div><b>{formatTime(time.ifAwake ? time.wokeUpAt : time.sleepAt)}</b> ({!time.ifAwake ? 'sleep' : time.ifPredicted ? 'wake up' : 'woke up'})</div>
          <div><b>{formatTime(time.ifAwake ? time.sleepAt : time.wakeUpAt)}</b> ({time.ifAwake ? 'sleep' : 'wake up'})</div>
        </div>
      }
    </section>
  );
};

export default Sky;
