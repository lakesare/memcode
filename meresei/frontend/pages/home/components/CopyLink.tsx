import React, { useEffect, useRef, useState } from 'react';
import { SharedCalendar } from '../../../TYPES';
import api from '../../../services/api';

interface CopyLinkProps {
  calendar: SharedCalendar;
}

const copyWhenReady = async (linkPromise: Promise<string>) => {
  if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
    const blobPromise = linkPromise.then((link) => new Blob([link], { type: 'text/plain' }));
    await navigator.clipboard.write([new ClipboardItem({ 'text/plain': blobPromise })]);
  } else {
    await navigator.clipboard.writeText(await linkPromise);
  }
};

const CopyLink: React.FC<CopyLinkProps> = ({ calendar }) => {
  const [status, setStatus] = useState<'idle' | 'loading' | 'copied'>('idle');
  const [linkToCopyByHand, setLinkToCopyByHand] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const calendarJson = JSON.stringify(calendar);
  const latestCalendarJson = useRef(calendarJson);
  latestCalendarJson.current = calendarJson;
  const made = useRef<{ calendarJson: string, link: string } | null>(null);

  useEffect(() => {
    setStatus('idle');
    setLinkToCopyByHand(null);
    setError(null);
  }, [calendarJson]);

  const getLink = async () => {
    if (made.current?.calendarJson === calendarJson) return made.current.link;
    const { id } = await api.post('SharedCalendarApi.create', { calendar });
    const link = `${window.location.origin}/calendar/${id}`;
    made.current = { calendarJson, link };
    return link;
  };

  const copy = async () => {
    setStatus('loading');
    setError(null);
    const ifCurrent = () => latestCalendarJson.current === calendarJson;
    const linkPromise = getLink();
    const copied = copyWhenReady(linkPromise).then(() => true, () => false);
    try {
      const link = await linkPromise;
      const ifCopied = await copied;
      if (!ifCurrent()) return;
      setStatus(ifCopied ? 'copied' : 'idle');
      setLinkToCopyByHand(ifCopied ? null : link);
    } catch (e) {
      if (!ifCurrent()) return;
      setStatus('idle');
      setError((e as Error).message);
    }
  };

  return (
    <div className="copy-link">
      <div className="hint">Click an hour in the calendar to mark it as free or busy.</div>
      <button type="button" className="green-button" disabled={status === 'loading'} onClick={copy}>
        {status === 'copied' ? 'Link copied' : 'Copy link'}
      </button>
      {linkToCopyByHand && <input type="text" readOnly aria-label="Link to this calendar" value={linkToCopyByHand} onFocus={(e) => e.target.select()}/>}
      {error && <div className="error" role="alert">{error}</div>}
    </div>
  );
};

export default CopyLink;
