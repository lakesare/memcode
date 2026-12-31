const formatDuration = (hours: number) => {
  const minutes = Math.round(Math.abs(hours) * 60);
  const h   = Math.floor(minutes / 60);
  const min = minutes % 60;
  return [h > 0 ? `${h}h` : '', min > 0 || h === 0 ? `${min}min` : ''].filter(Boolean).join(' ');
};

export default formatDuration;
