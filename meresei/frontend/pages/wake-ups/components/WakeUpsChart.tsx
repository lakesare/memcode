import React from 'react';
import moment from 'moment';
import { Chart as ChartJS, LinearScale, PointElement, LineElement, Tooltip, ScatterController } from 'chart.js';
import { Scatter } from 'react-chartjs-2';
import { WakeUp } from '../../../TYPES';

ChartJS.register(LinearScale, PointElement, LineElement, Tooltip, ScatterController);

interface WakeUpsChartProps {
  wakeUps: WakeUp[];
  trends: Date[][];
  cycleLength: number;
}

const WakeUpsChart: React.FC<WakeUpsChartProps> = ({ wakeUps, trends, cycleLength }) => {
  const firstDay = moment(wakeUps[wakeUps.length - 1].wokeUpAt).startOf('day');

  const toPoint = (date: string | Date) => {
    const time = moment(date);
    return {
      x: time.clone().startOf('day').diff(firstDay, 'days'),
      y: time.hours() + time.minutes() / 60
    };
  };

  const datesPerCycle = Math.max(1, Math.round(cycleLength / 24));
  const shiftPerDate  = cycleLength / datesPerCycle - 24;
  const exitEdge      = shiftPerDate > 0 ? 24 : 0;

  const trendPoints = trends.flatMap((trend) => {
    const points = trend.map(toPoint).flatMap((point, i, all) => {
      const previous = all[i - 1];
      if (!previous || Math.abs(point.y - previous.y) <= 12) return [point];
      return [
        { x: previous.x + Math.min(datesPerCycle, (exitEdge - previous.y) / shiftPerDate), y: exitEdge },
        { x: point.x, y: NaN },
        { x: point.x + Math.max(-datesPerCycle, (24 - exitEdge - point.y) / shiftPerDate), y: 24 - exitEdge },
        point
      ];
    });
    return [...points, { x: points[points.length - 1].x, y: NaN }];
  });

  const formatDay  = (day: number) => firstDay.clone().add(day, 'days').format('MMM D');
  const formatHour = (hours: number) => moment().startOf('day').add(Math.round(hours * 60), 'minutes').format('HH:mm');

  return <div className="chart">
    <Scatter
      data={{
        datasets: [
          {
            data: wakeUps.map((wakeUp) => toPoint(wakeUp.wokeUpAt)),
            backgroundColor: 'rgb(34, 197, 94)',
            pointRadius: 5,
            pointHoverRadius: 7
          },
          {
            data: trendPoints,
            borderColor: 'rgba(143, 143, 141, 0.6)',
            borderWidth: 2,
            pointRadius: 0,
            pointHitRadius: 0,
            showLine: true
          }
        ]
      }}
      options={{
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: { label: ({ parsed }) => `${formatDay(parsed.x as number)}, ${formatHour(parsed.y as number)}` }
          }
        },
        scales: {
          x: { ticks: { precision: 0, callback: (value) => formatDay(Number(value)) } },
          y: { min: 0, max: 24, reverse: true, ticks: { stepSize: 4, callback: (value) => `${String(value).padStart(2, '0')}:00` } }
        }
      }}
    />
  </div>;
};

export default WakeUpsChart;
