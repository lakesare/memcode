const formatUtcOffset = (hours: number) => {
  const minutes = Math.round(Math.abs(hours) * 60);
  const sign    = hours < 0 ? '−' : '+';
  return `UTC${sign}${Math.floor(minutes / 60)}${minutes % 60 ? `:${String(minutes % 60).padStart(2, '0')}` : ''}`;
};

export default formatUtcOffset;
