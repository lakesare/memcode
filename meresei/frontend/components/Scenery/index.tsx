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
    <SunOrMoon phase={phase}/>
    <Fields/>
  </div>
);

export { SunOrMoon, Fields, Frieze };
