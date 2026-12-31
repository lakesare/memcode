import React from 'react';
import moment from 'moment';
import { PersonalTime, Phase } from '../../../TYPES';
import formatDuration from '../../../services/formatDuration';

interface SkyProps {
  phase: Phase;
  personalTime: PersonalTime | null;
  ifReady: boolean;
  addNow: () => void;
}

const phases: Phase[] = ['morning', 'day', 'evening', 'night'];

const stars = Array.from({ length: 110 }, (_, i) => ({
  left: (i * 61.803) % 100,
  top:  (i * 37.71 + (i % 7) * 5) % 74,
  size: 1 + (i % 5 === 0 ? 1.5 : i % 3 === 0 ? 0.8 : 0)
})).filter((star) => star.left < 22 || star.left > 78 || star.top < 28);

const onArc = (progress: number) => ({
  left: `${50 - 50 * Math.cos(Math.PI * progress)}%`,
  top:  `${100 - 100 * Math.sin(Math.PI * progress)}%`
});

const formatTime = (date: Date) => moment(date).format('HH:mm');

const titles = { morning: 'Your morning', day: 'Your day', evening: 'Your evening', night: 'Your night' };

const Sky: React.FC<SkyProps> = ({ phase, personalTime, ifReady, addNow }) => {
  const time = personalTime;

  const renderText = () => {
    if (!ifReady) {
      return null;
    } else if (!time) {
      return <>
        <div className="title">Your sun hasn't risen yet</div>
        <h1 className="question">When did you wake up?</h1>
        <button type="button" className="sky-button -main" onClick={addNow}>Just now</button>
        <p>Or click a day below and type the time.</p>
      </>;
    } else if (time.ifAwake) {
      const ifLongAwake = time.hoursIntoDay > 6;
      return <>
        <div className="title">{titles[phase]}{time.ifPredicted && ', if you kept to your rhythm'}</div>
        <h1>{formatDuration(time.hoursLeft)}</h1>
        <p>{time.hoursLeft < 1 ? 'left. Get ready for bed, even if it’s light outside.' : 'until you go to sleep'}</p>
        {(time.ifPredicted || ifLongAwake) && <button type="button" className={`sky-button ${time.ifPredicted ? '-main' : ''}`} onClick={addNow}>I woke up just now</button>}
      </>;
    } else {
      const ifMayGetUp = time.progress > 0.8;
      return <>
        <div className="title">{titles.night}{time.ifPredicted && ', if you kept to your rhythm'}</div>
        <h1>{formatDuration(time.hoursLeft)}</h1>
        <p>{ifMayGetUp ? 'of sleep left. If you feel rested, you can get up.' : 'of sleep left. If you woke up, go back to sleep.'}</p>
        <button type="button" className={`sky-button ${ifMayGetUp ? '-main' : ''}`} onClick={addNow}>I woke up just now</button>
      </>;
    }
  };

  const nOfHours = time ? moment(time.ifAwake ? time.sleepAt : time.wakeUpAt).diff(time.ifAwake ? time.wokeUpAt : time.sleepAt, 'hours', true) : 16;
  const hourDots = Array.from({ length: Math.ceil(nOfHours) + 1 }, (_, i) => Math.min(1, i / nOfHours));
  const progress = time ? time.progress : 0;

  return (
    <section className="sky">
      {phases.map((other) => <div key={other} className={`light -${other} ${other === phase ? '-current' : ''}`}/>)}
      <div className="stars">
        {stars.map((star, i) => <span key={i} style={{ left: `${star.left}%`, top: `${star.top}%`, width: star.size, height: star.size }}/>)}
      </div>

      <div className="arc" aria-hidden="true">
        {hourDots.map((dot) => <span key={dot} className={`hour ${dot <= progress ? '-passed' : ''}`} style={onArc(dot)}/>)}
        {ifReady && <div className={phase === 'night' ? 'moon' : 'sun'} style={onArc(progress)}/>}
      </div>

      <svg className="hills" viewBox="0 0 1200 120" preserveAspectRatio="none" aria-hidden="true">
        <path className="far" d="M0 50 C 180 6, 330 14, 540 44 S 900 66, 1200 14 V 120 H 0 Z"/>
        <path className="near" d="M0 100 C 240 84, 470 116, 720 100 S 1050 90, 1200 104 V 120 H 0 Z"/>
      </svg>

      <div className="now">{renderText()}</div>

      {
        ifReady && time &&
        <div className="ends">
          <div>
            <b>{formatTime(time.ifAwake ? time.wokeUpAt : time.sleepAt)}</b>
            <span>{!time.ifAwake ? 'sleep' : time.ifPredicted ? 'wake up' : 'you woke up'}</span>
          </div>
          <div>
            <b>{formatTime(time.ifAwake ? time.sleepAt : time.wakeUpAt)}</b>
            <span>{time.ifAwake ? 'sleep' : 'wake up'}</span>
          </div>
        </div>
      }
    </section>
  );
};

export default Sky;
