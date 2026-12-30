import { WakeUp } from '../TYPES';

const hour = 60 * 60 * 1000;
const longestCountableGap = 7 * 24;

const mean = (numbers: number[]) => numbers.reduce((a, b) => a + b, 0) / numbers.length;

const median = (numbers: number[]) => {
  const sorted = [...numbers].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};

const analyzeWakeUps = (wakeUps: WakeUp[], nOfHoursInDay: number) => {
  const expectedLength = nOfHoursInDay >= 12 ? nOfHoursInDay : 25;
  const hours = wakeUps.map((wakeUp) => new Date(wakeUp.wokeUpAt).getTime() / hour).sort((a, b) => a - b);

  const oneDayGaps  = hours.slice(1).map((time, i) => time - hours[i]).filter((gap) => gap > expectedLength * 0.65 && gap < expectedLength * 1.45);
  const roughLength = oneDayGaps.length > 0 ? median(oneDayGaps) : expectedLength;

  const stretches: { cycle: number, time: number }[][] = [];
  hours.forEach((time, i) => {
    const gap = i > 0 ? time - hours[i - 1] : Infinity;
    if (gap > longestCountableGap) {
      stretches.push([{ cycle: 0, time }]);
    } else {
      const stretch = stretches[stretches.length - 1];
      stretch.push({ cycle: stretch[stretch.length - 1].cycle + Math.round(gap / roughLength), time });
    }
  });

  const centered = stretches.map((stretch) => {
    const meanCycle = mean(stretch.map(({ cycle }) => cycle));
    const meanTime  = mean(stretch.map(({ time }) => time));
    return {
      meanCycle, meanTime,
      lastCycle:  stretch[stretch.length - 1].cycle,
      covariance: stretch.reduce((sum, { cycle, time }) => sum + (cycle - meanCycle) * (time - meanTime), 0),
      variance:   stretch.reduce((sum, { cycle }) => sum + (cycle - meanCycle) ** 2, 0)
    };
  });

  if (!centered.some(({ lastCycle }, i) => lastCycle >= 2 && stretches[i].length >= 3)) return null;

  const cycleLength =
    centered.reduce((sum, { covariance }) => sum + covariance, 0) /
    centered.reduce((sum, { variance }) => sum + variance, 0);

  const trends = centered
    .filter(({ lastCycle }) => lastCycle > 0)
    .map(({ meanCycle, meanTime, lastCycle }) =>
      Array.from({ length: lastCycle + 1 }, (_, cycle) => new Date((meanTime + cycleLength * (cycle - meanCycle)) * hour))
    );

  return { cycleLength, trends, ifHasLongGaps: stretches.length > 1 };
};

export default analyzeWakeUps;
