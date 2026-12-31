import React, { useRef } from 'react';
import { Phase } from '../../../TYPES';
import { SunOrMoon } from '../../../components/Scenery';

interface SunButtonProps {
  phase: Phase;
  progress: number;
  ifOpen: boolean;
  toggle: () => void;
}

const SunButton: React.FC<SunButtonProps> = ({ phase, progress, ifOpen, toggle }) => {
  const turningRef     = useRef<HTMLDivElement>(null);
  const ifTravelingRef = useRef(false);
  const direction      = phase === 'night' ? -1 : 1;

  const turn = (getAngle: (current: number) => number, options: KeyframeAnimationOptions) => {
    const element = turningRef.current;
    if (!element || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return null;
    const matrix  = new DOMMatrix(getComputedStyle(element).transform);
    const current = Math.atan2(matrix.b, matrix.a) * 180 / Math.PI;
    element.getAnimations().forEach((animation) => animation.cancel());
    return element.animate(
      [{ transform: `rotate(${current}deg)` }, { transform: `rotate(${getAngle(current)}deg)` }],
      { fill: 'forwards', ...options }
    );
  };

  const startTurning = () => {
    if (ifTravelingRef.current) return;
    phase === 'night' ?
      turn(() => -24, { duration: 900, easing: 'ease' }) :
      turn((current) => current + 360, { duration: 14000, iterations: Infinity });
  };

  const turnBack = () => {
    if (ifTravelingRef.current) return;
    turn(() => 0, { duration: 1500, easing: 'cubic-bezier(0.3, 0, 0.2, 1)' });
  };

  const travel = () => {
    toggle();
    const animation = turn((current) => {
      const turned = (current * direction + 360) % 360;
      return current + direction * (turned > 180 ? 720 - turned : 360 - turned);
    }, { duration: 1700, easing: 'cubic-bezier(0.45, 0.05, 0.2, 1)' });
    if (!animation) return;
    ifTravelingRef.current = true;
    animation.onfinish = () => {
      ifTravelingRef.current = false;
      if (turningRef.current?.matches(':hover')) startTurning();
    };
  };

  return (
    <button
      type="button" className="sun-button" style={{ '--progress': progress } as React.CSSProperties}
      aria-expanded={ifOpen} aria-label={ifOpen ? 'Hide my day' : 'Show my day'}
      onClick={travel} onMouseEnter={startTurning} onMouseLeave={turnBack}
    >
      <div ref={turningRef}><SunOrMoon phase={phase}/></div>
    </button>
  );
};

export default SunButton;
