import React, { useEffect, useRef, useState } from 'react';
import moment from 'moment';
import { WakeUp } from '../../../TYPES';
import { toPoint, getChartLines, getNightBars } from '../../../services/getChartLines';

interface RhythmChartProps {
  wakeUps: WakeUp[];
  trends: Date[][];
  cycleLength: number;
  nOfHoursAsleep: number;
}

const height = 340;
const space  = { top: 10, right: 6, bottom: 30, left: 46 };
const nOfForecastDays = 7;

const RhythmChart: React.FC<RhythmChartProps> = ({ wakeUps, trends, cycleLength, nOfHoursAsleep }) => {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [hovered, setHovered] = useState<number | null>(null);

  useEffect(() => {
    if (!wrapperRef.current) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(wrapperRef.current);
    return () => observer.disconnect();
  }, []);

  const firstDay = moment(wakeUps[wakeUps.length - 1].wokeUpAt).startOf('day');
  const points   = wakeUps.map((wakeUp) => toPoint(wakeUp.wokeUpAt, firstDay));

  const latest    = new Date(wakeUps[0].wokeUpAt);
  const lastTrend = trends[trends.length - 1];
  const ifFitted  = lastTrend && Math.abs(lastTrend[lastTrend.length - 1].getTime() - latest.getTime()) < 12 * 3600 * 1000;
  const start     = ifFitted ? lastTrend[lastTrend.length - 1] : latest;
  const forecast  = Array.from(
    { length: Math.ceil(nOfForecastDays * 24 / cycleLength) + 1 },
    (_, i) => new Date(start.getTime() + i * cycleLength * 3600 * 1000)
  );

  const nOfDates = toPoint(forecast[forecast.length - 1], firstDay).day + 1;
  const column   = Math.max(0, width - space.left - space.right) / nOfDates;
  const x = (day: number) => space.left + (day + 0.5) * column;
  const y = (hour: number) => space.top + hour / 24 * (height - space.top - space.bottom);

  const toPath = (lines: { day: number, hour: number }[][]) =>
    lines.map((line) => 'M' + line.map((point) => `${x(point.day).toFixed(1)} ${y(point.hour).toFixed(1)}`).join('L')).join('');

  const labelEvery = Math.max(1, Math.ceil(64 / Math.max(column, 1)));
  const formatDay  = (day: number) => firstDay.clone().add(day, 'days').format('MMM D');

  const renderNights = (dates: (string | Date)[], className: string) =>
    dates.flatMap((date, i) =>
      getNightBars(date, nOfHoursAsleep, firstDay)
        .filter((bar) => bar.day >= 0)
        .map((bar) =>
          <rect
            key={`${i}-${bar.day}`} className={className} rx={Math.min(3, column * 0.2)}
            x={x(bar.day) - column * 0.4} width={column * 0.8} y={y(bar.from)} height={Math.max(0, y(bar.to) - y(bar.from))}
          />
        )
    );

  const onPointerMove = (event: React.PointerEvent<SVGSVGElement>) => {
    const box  = event.currentTarget.getBoundingClientRect();
    const near = points
      .map((point, i) => ({ i, distance: Math.hypot(x(point.day) - (event.clientX - box.left), y(point.hour) - (event.clientY - box.top)) }))
      .sort((a, b) => a.distance - b.distance)[0];
    setHovered(near.distance < 40 ? near.i : null);
  };

  return (
    <div className="rhythm-chart" ref={wrapperRef}>
      {
        width > 0 &&
        <svg width={width} height={height} role="img" aria-label="Your wake-ups by date and time" onPointerMove={onPointerMove} onPointerLeave={() => setHovered(null)}>
          {[0, 6, 12, 18, 24].map((hour) =>
            <g key={hour}>
              <line className="grid" x1={space.left} x2={width - space.right} y1={y(hour)} y2={y(hour)}/>
              <text className="label" x={space.left - 8} y={y(hour) + 4} textAnchor="end">{String(hour).padStart(2, '0')}:00</text>
            </g>
          )}
          {Array.from({ length: nOfDates }, (_, day) => day).filter((day) => day % labelEvery === 0 && x(day) < width - 24).map((day) =>
            <text key={day} className="label" x={x(day)} y={height - 8} textAnchor="middle">{formatDay(day)}</text>
          )}

          {renderNights(wakeUps.map((wakeUp) => wakeUp.wokeUpAt), 'night')}
          {renderNights(forecast.slice(1), 'night -forecast')}

          <path className="regression" d={toPath(trends.flatMap((trend) => getChartLines(trend, cycleLength, firstDay)))}/>
          <path className="regression -forecast" d={toPath(getChartLines(forecast, cycleLength, firstDay))}/>

          {points.map((point, i) => <circle key={wakeUps[i].id} className={`wake-up ${i === hovered ? '-hovered' : ''}`} cx={x(point.day)} cy={y(point.hour)} r={Math.max(3, Math.min(5.5, column * 0.28))}/>)}
        </svg>
      }
      {
        hovered !== null && points[hovered] &&
        <div className="tooltip" style={{ left: Math.min(Math.max(x(points[hovered].day), 70), width - 70), top: y(points[hovered].hour) }}>
          {moment(wakeUps[hovered].wokeUpAt).format('ddd, MMM D')} <b>{moment(wakeUps[hovered].wokeUpAt).format('HH:mm')}</b>
        </div>
      }
    </div>
  );
};

export default RhythmChart;
