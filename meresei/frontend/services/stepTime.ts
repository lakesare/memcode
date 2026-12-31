const stepTime = (text: string, caret: number, direction: 1 | -1) => {
  const match = text.match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return null;

  const ifHours = caret <= match[1].length;
  const minutes = parseInt(match[1]) * 60 + parseInt(match[2]) + direction * (ifHours ? 60 : 1);
  const inDay   = ((minutes % 1440) + 1440) % 1440;
  const pad     = (n: number) => String(n).padStart(2, '0');

  return {
    text:      `${pad(Math.floor(inDay / 60))}:${pad(inDay % 60)}`,
    selection: (ifHours ? [0, 2] : [3, 5]) as [number, number]
  };
};

export default stepTime;
