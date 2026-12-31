type Kind = 'awake' | 'asleep' | 'padding' | 'off';

interface Block {
  kind: Kind;
  from: number;
  to: number;
}

interface Options {
  firstWakeUp: number;
  until: number;
  nOfHoursAwake: number;
  nOfHoursInDay: number;
  paddingTop: number;
  paddingBottom: number;
  ifHidePadding: boolean;
}

const hour = 60 * 60 * 1000;

const getSleepBlocks = ({ firstWakeUp, until, nOfHoursAwake, nOfHoursInDay, paddingTop, paddingBottom, ifHidePadding }: Options) => {
  const blocks: Block[] = [];
  const wakeUps: number[] = [];
  const paddingKind = ifHidePadding ? 'off' : 'padding';

  for (let wakeUp = firstWakeUp - nOfHoursInDay * hour; wakeUp < until; wakeUp += nOfHoursInDay * hour) {
    const bedtime = wakeUp + nOfHoursAwake * hour;
    const from    = Math.min(wakeUp + paddingTop * hour, bedtime);
    const to      = Math.max(bedtime - paddingBottom * hour, from);
    if (from > wakeUp) blocks.push({ kind: paddingKind, from: wakeUp, to: from });
    if (to > from)     blocks.push({ kind: 'awake', from, to });
    if (bedtime > to)  blocks.push({ kind: paddingKind, from: to, to: bedtime });
    blocks.push({ kind: 'asleep', from: bedtime, to: wakeUp + nOfHoursInDay * hour });
    wakeUps.push(wakeUp);
  }
  return { blocks, wakeUps };
};

export default getSleepBlocks;
