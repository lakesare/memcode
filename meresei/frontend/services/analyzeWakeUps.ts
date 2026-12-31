import { WakeUp } from '../TYPES';

const hour = 60 * 60 * 1000;
const longestCountableGap = 7 * 24;

const tValues = [12.7, 4.3, 3.18, 2.78, 2.57, 2.45, 2.36, 2.31, 2.26, 2.23];

const mean = (numbers: number[]) => numbers.reduce((a, b) => a + b, 0) / numbers.length;

const median = (numbers: number[]) => {
  const sorted = [...numbers].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};

const analyzeWakeUps = (wakeUps: WakeUp[], nOfHoursInDay: number) => {
  const hours = wakeUps.map((wakeUp) => new Date(wakeUp.wokeUpAt).getTime() / hour).sort((a, b) => a - b);

  if (hours.length < 3) return null;

  const gaps = hours.slice(1).map((time, i) => time - hours[i]);
  const ifSettingFits  = nOfHoursInDay >= 12 && median(gaps) > nOfHoursInDay * 0.65;
  const expectedLength = ifSettingFits ? nOfHoursInDay : 25;

  const oneDayGaps  = gaps.filter((gap) => gap > expectedLength * 0.65 && gap < expectedLength * 1.45);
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

  const squaredErrors = stretches.reduce((sum, stretch, i) =>
    sum + stretch.reduce((stretchSum, { cycle, time }) =>
      stretchSum + (time - centered[i].meanTime - cycleLength * (cycle - centered[i].meanCycle)) ** 2, 0), 0);
  const degreesOfFreedom = hours.length - stretches.length - 1;
  const tValue           = degreesOfFreedom <= tValues.length ? tValues[degreesOfFreedom - 1] : 2.1;
  const totalVariance    = centered.reduce((sum, { variance }) => sum + variance, 0);
  const margin           = tValue * Math.sqrt(squaredErrors / degreesOfFreedom / totalVariance);

  const longestStretch = stretches.reduce((longest, stretch) =>
    stretch[stretch.length - 1].cycle > longest[longest.length - 1].cycle ? stretch : longest);
  const first = longestStretch[0];
  const last  = longestStretch[longestStretch.length - 1];

  return {
    cycleLength, margin, trends,
    ifHasLongGaps: stretches.length > 1,
    longest: {
      from:    new Date(first.time * hour),
      to:      new Date(last.time * hour),
      nOfDays: last.cycle
    }
  };
};

export default analyzeWakeUps;
