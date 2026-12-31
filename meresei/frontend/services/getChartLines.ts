import moment, { Moment } from 'moment';

interface Point {
  day: number;
  hour: number;
}

const toPoint = (date: string | Date, firstDay: Moment): Point => {
  const time = moment(date);
  return {
    day:  Math.round(time.clone().startOf('day').diff(firstDay, 'days', true)),
    hour: time.hours() + time.minutes() / 60
  };
};

const getChartLines = (dates: Date[], cycleLength: number, firstDay: Moment): Point[][] => {
  const datesPerCycle = Math.max(1, Math.round(cycleLength / 24));
  const shiftPerDate  = cycleLength / datesPerCycle - 24;
  const exitEdge      = shiftPerDate > 0 ? 24 : 0;

  const lines: Point[][] = [];
  dates.map((date) => toPoint(date, firstDay)).forEach((point, i, points) => {
    const previous = points[i - 1];
    if (!previous) {
      lines.push([point]);
    } else if (Math.abs(point.hour - previous.hour) <= 12) {
      lines[lines.length - 1].push(point);
    } else {
      lines[lines.length - 1].push({
        day:  previous.day + Math.min(datesPerCycle, (exitEdge - previous.hour) / shiftPerDate),
        hour: exitEdge
      });
      lines.push([
        { day: point.day + Math.max(-datesPerCycle, (24 - exitEdge - point.hour) / shiftPerDate), hour: 24 - exitEdge },
        point
      ]);
    }
  });
  return lines;
};

const getNightBars = (wokeUpAt: string | Date, nOfHoursAsleep: number, firstDay: Moment) => {
  const { day, hour } = toPoint(wokeUpAt, firstDay);
  const bars = [];
  let end   = hour;
  let inDay = day;
  let left  = Math.min(nOfHoursAsleep, 72);
  while (left > 0.01) {
    const start = Math.max(0, end - left);
    bars.push({ day: inDay, from: start, to: end });
    left -= end - start;
    end = 24;
    inDay -= 1;
  }
  return bars;
};

export { toPoint, getChartLines, getNightBars };
