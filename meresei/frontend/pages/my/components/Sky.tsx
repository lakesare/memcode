import React from 'react';
import moment from 'moment';
import { PersonalTime, Phase } from '../../../TYPES';
import formatDuration from '../../../services/formatDuration';
import Engraving from './Engraving';
import sun from '../images/sun.webp';
import sunFill from '../images/sun-fill.webp';
import moon from '../images/moon.webp';
import moonFill from '../images/moon-fill.webp';
import moonDisc from '../images/moon-disc.webp';
import moonFace from '../images/moon-face.webp';
import hills from '../images/hills.webp';
import hillsFill from '../images/hills-fill.webp';
import star1 from '../images/star-1.webp';
import star2 from '../images/star-2.webp';
import star3 from '../images/star-3.webp';
import star4 from '../images/star-4.webp';

interface SkyProps {
  phase: Phase;
  personalTime: PersonalTime | null;
  ifReady: boolean;
  addNow: () => void;
}

const starImages = [star3, star4, star1, star3, star4, star3, star2, star4];

const stars = Array.from({ length: 44 }, (_, i) => {
  const ifBig = [2, 6].includes(i % 8);
  return {
    src:  starImages[i % 8],
    left: (i * 61.803 + 3) % 100,
    top:  (i * 38.2 + (i % 5) * 4) % 64,
    size: ifBig ? 34 + (i % 3) * 7 : 9 + (i % 4) * 3
  };
}).filter((star) => star.left < 24 || star.left > 76 || star.top < 24);

const onArc = (progress: number) => ({
  left: `${50 - 50 * Math.cos(Math.PI * progress)}%`,
  top:  `${100 - 100 * Math.sin(Math.PI * progress)}%`
});

const formatTime = (date: Date) => moment(date).format('HH:mm');

const renderDuration = (hours: number) =>
  <h1>
    {formatDuration(hours).split(' ').map((part) =>
      <span key={part} className="part">{parseInt(part)}<small>{part.replace(/\d+/, '')}</small></span>
    )}
  </h1>;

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
        <p>Or type it below, under “When I woke up”.</p>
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
        <p>{ifMayGetUp ? 'of sleep left. If you feel rested, you can get up.' : 'of sleep left. If you woke up, go back to sleep.'}</p>
        {time.ifPredicted && <p className="guess">if you kept to your rhythm</p>}
        <button type="button" className={`sky-button ${ifMayGetUp ? '-main' : ''}`} onClick={addNow}>I woke up just now</button>
      </>;
    }
  };

  const nOfHours = time ? moment(time.ifAwake ? time.sleepAt : time.wakeUpAt).diff(time.ifAwake ? time.wokeUpAt : time.sleepAt, 'hours', true) : 16;
  const hourDots = Array.from({ length: Math.ceil(nOfHours) + 1 }, (_, i) => Math.min(1, i / nOfHours));
  const progress = time ? time.progress : 0;

  return (
    <section className="sky">
      <div className="stars" aria-hidden="true">
        {stars.map((star, i) => <Engraving key={i} src={star.src} className={`star ${star.top >= 24 ? '-low' : ''}`} style={{ left: `${star.left}%`, top: `${star.top}%`, width: star.size, height: star.size }}/>)}
      </div>

      <div className="arc" aria-hidden="true">
        {hourDots.map((dot) => <span key={dot} className={`hour ${dot <= progress ? '-passed' : ''}`} style={onArc(dot)}/>)}
        {
          ifReady &&
          <div className={`body ${phase === 'night' ? '-moon' : '-sun'}`} style={onArc(progress)}>
            {
              phase === 'night' ?
                <>
                  <Engraving src={moonDisc} className="disc"/>
                  <Engraving src={moonFace} className="face"/>
                  <Engraving src={moonFill} className="fill"/>
                  <Engraving src={moon} className="ink"/>
                </> :
                <>
                  <Engraving src={sunFill} className="fill"/>
                  <Engraving src={sun} className="ink"/>
                </>
            }
          </div>
        }
      </div>

      <div className="hills" aria-hidden="true">
        <Engraving src={hillsFill} className="fill"/>
        <Engraving src={hills} className="ink"/>
      </div>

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
