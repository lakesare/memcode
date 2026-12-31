import React from 'react';
import moment from 'moment';
import { PersonalTime, Phase } from '../../../TYPES';
import { Stars, Fields } from '../../../components/Scenery';
import useIfSkyIsOpen from '../../../hooks/useIfSkyIsOpen';
import SunButton from './SunButton';

interface SkyProps {
  phase: Phase;
  personalTime: PersonalTime;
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

const Sky: React.FC<SkyProps> = ({ phase, personalTime: time }) => {
  const [ifOpen, setIfOpen] = useIfSkyIsOpen();

  const renderText = () => {
    if (time.ifAwake) {
      return <>
        {renderDuration(time.hoursLeft)}
        <p>{time.hoursLeft < 1 ? 'left. Get ready for bed, even if it’s light outside.' : 'until you go to sleep'}</p>
        {time.ifPredicted && <p className="guess">if you kept to your rhythm</p>}
      </>;
    } else {
      const ifMayGetUp = time.progress > 0.8;
      return <>
        {renderDuration(time.hoursLeft)}
        <p>{ifMayGetUp ? 'of sleep left. If you feel rested, get up.' : 'of sleep left. Go back to sleep.'}</p>
        {time.ifPredicted && <p className="guess">if you kept to your rhythm</p>}
      </>;
    }
  };

  const nOfHours = moment(time.ifAwake ? time.sleepAt : time.wakeUpAt).diff(time.ifAwake ? time.wokeUpAt : time.sleepAt, 'hours', true);
  const hourDots = Array.from({ length: Math.ceil(nOfHours) + 1 }, (_, i) => Math.min(1, i / nOfHours));

  return (
    <section className={`sky ${ifOpen ? '' : '-closed'}`}>
      <Stars/>

      <div className="arc">
        {hourDots.map((dot) => <span key={dot} className={`hour ${dot <= time.progress ? '-passed' : ''}`} style={onArc(dot)}/>)}
        <SunButton phase={phase} progress={time.progress} ifOpen={ifOpen} toggle={() => setIfOpen(!ifOpen)}/>
      </div>

      <Fields/>

      <div className="now">{renderText()}</div>

      <div className="ends">
        <div><b>{formatTime(time.ifAwake ? time.wokeUpAt : time.sleepAt)}</b> ({!time.ifAwake ? 'sleep' : time.ifPredicted ? 'wake up' : 'woke up'})</div>
        <div><b>{formatTime(time.ifAwake ? time.sleepAt : time.wakeUpAt)}</b> ({time.ifAwake ? 'sleep' : 'wake up'})</div>
      </div>
    </section>
  );
};

export default Sky;
