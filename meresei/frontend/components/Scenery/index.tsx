import React from 'react';
import { Phase } from '../../TYPES';
import Engraving from './Engraving';
import sun from './images/sun.webp';
import sunFill from './images/sun-fill.webp';
import moon from './images/moon.webp';
import moonFill from './images/moon-fill.webp';
import moonDisc from './images/moon-disc.webp';
import moonFace from './images/moon-face.webp';
import fields from './images/fields.webp';
import fieldsFill from './images/fields-fill.webp';
import star1 from './images/star-1.webp';
import star2 from './images/star-2.webp';
import star3 from './images/star-3.webp';
import star4 from './images/star-4.webp';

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

const Stars: React.FC = () => (
  <div className="stars" aria-hidden="true">
    {stars.map((star, i) => <Engraving key={i} src={star.src} className={`star ${star.top >= 24 ? '-low' : ''}`} style={{ left: `${star.left}%`, top: `${star.top}%`, width: star.size, height: star.size }}/>)}
  </div>
);

const SunOrMoon: React.FC<{ phase: Phase, style?: React.CSSProperties }> = ({ phase, style }) => (
  <div className={`body ${phase === 'night' ? '-moon' : '-sun'}`} style={style} aria-hidden="true">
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
);

const Fields: React.FC = () => (
  <div className="land" aria-hidden="true">
    <Engraving src={fieldsFill} className="fill"/>
    <Engraving src={fields} className="ink"/>
  </div>
);

const Frieze: React.FC<{ phase: Phase }> = ({ phase }) => (
  <div className="sky -frieze">
    <Stars/>
    <SunOrMoon phase={phase}/>
    <Fields/>
  </div>
);

export { Stars, SunOrMoon, Fields, Frieze };
