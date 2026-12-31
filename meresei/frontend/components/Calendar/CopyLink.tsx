import React, { useEffect, useRef, useState } from 'react';
import { SharedCalendar } from '../../TYPES';
import api from '../../services/api';
import NumberInput from './NumberInput';

interface CopyLinkProps {
  calendar: SharedCalendar;
  nOfDaysShown: number;
}

const maxNOfDays = 366;

const copyWhenReady = async (linkPromise: Promise<string>) => {
  if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
    const blobPromise = linkPromise.then((link) => new Blob([link], { type: 'text/plain' }));
    await navigator.clipboard.write([new ClipboardItem({ 'text/plain': blobPromise })]);
  } else {
    await navigator.clipboard.writeText(await linkPromise);
  }
};

const CopyLink: React.FC<CopyLinkProps> = ({ calendar: wholeCalendar, nOfDaysShown }) => {
  const [ifOpen, setIfOpen]             = useState(false);
  const [typedNOfDays, setTypedNOfDays] = useState<string | null>(null);

  const nOfDaysText = typedNOfDays === null ? String(nOfDaysShown) : typedNOfDays;
  const nOfDays     = Math.max(1, Math.min(maxNOfDays, parseInt(nOfDaysText) || nOfDaysShown));
  const calendar    = { ...wholeCalendar, formState: { ...wholeCalendar.formState, daysToGenerate: String(nOfDays) } };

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

  const rootRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!ifOpen) return;
    const onPointerDown = (event: PointerEvent) => { if (!rootRef.current?.contains(event.target as Node)) setIfOpen(false); };
    const onKeyDown     = (event: KeyboardEvent) => { if (event.key === 'Escape') setIfOpen(false); };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [ifOpen]);

  const toggle = () => {
    setIfOpen(!ifOpen);
    setStatus('idle');
  };

  const onStep = (_name: string, direction: 1 | -1): [number, number] => {
    setTypedNOfDays(String(Math.max(1, Math.min(maxNOfDays, nOfDays + direction))));
    return [0, 5];
  };

  const getLink = async () => {
    if (made.current?.calendarJson === calendarJson) return made.current.link;
    const { id } = await api.post('SharedCalendarApi.create', { calendar });
    const link = `${window.location.origin}/calendar/${id}`;
    made.current = { calendarJson, link };
    return link;
  };

  const copy = async (event: React.FormEvent) => {
    event.preventDefault();
    if (status === 'loading') return;
    setTypedNOfDays(typedNOfDays === null ? null : String(nOfDays));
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
    <div className="copy-link" ref={rootRef}>
      <button type="button" className="main-button" aria-expanded={ifOpen} onClick={toggle}>Copy link</button>
      {
        ifOpen &&
        <form className="link-panel" onSubmit={copy}>
          <label>
            Show <NumberInput name="nOfDaysInLink" label="Days in the link" value={nOfDaysText} onChange={(e) => setTypedNOfDays(e.target.value)} onStep={onStep}/> {nOfDays === 1 ? 'day' : 'days'}
          </label>
          <button type="submit" className="main-button" autoFocus>{status === 'copied' ? 'Copied' : 'Copy'}</button>
          {linkToCopyByHand && <input type="text" className="link" readOnly aria-label="Link to this calendar" value={linkToCopyByHand} onFocus={(e) => e.target.select()}/>}
          {error && <div className="error" role="alert">{error}</div>}
        </form>
      }
    </div>
  );
};

export default CopyLink;
