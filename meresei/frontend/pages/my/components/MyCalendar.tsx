import React, { useState } from 'react';
import moment from 'moment';
import { Cell, FormState } from '../../../TYPES';
import getRhythmSettings from '../../../services/getRhythmSettings';
import CopyLink from '../../home/components/CopyLink';
import NumberInput from './NumberInput';
import Timeline from './Timeline';

interface MyCalendarProps {
  formState: FormState;
  setFormState: React.Dispatch<React.SetStateAction<FormState>>;
  now: Date;
  startDate: string;
  clickedCells: Cell[];
  setClickedCells: React.Dispatch<React.SetStateAction<Cell[]>>;
}

const MyCalendar: React.FC<MyCalendarProps> = ({ formState, setFormState, now, startDate, clickedCells, setClickedCells }) => {
  const { nOfHoursAwake, nOfHoursInDay } = getRhythmSettings(formState);
  const userTimezone = moment().utcOffset() / 60;
  const [ifOptions, setIfOptions] = useState(false);

  const onChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const name  = e.target.name;
    const value = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
    setFormState((prevState) => ({
      ...prevState,
      [name]: value,
      ...(name === 'wakingTime' ? { wakingDayOffset: 0 } : {})
    }));
  };

  const input = (name: keyof FormState, label: string, placeholder?: string, wide?: boolean) =>
    <NumberInput name={name} label={label} placeholder={placeholder} wide={wide} value={formState[name] as string} onChange={onChange}/>;

  return (
    <section className="my-calendar">
      <p className="sentence">
        My day is {input('nOfHoursInDay', 'Hours in your day')} h {input('nOfMinutesInDay', 'Minutes in your day')} min long, and I'm awake for {input('nOfHoursAwake', 'Hours awake')} h of it.
        {' '}On {moment(startDate).add(formState.wakingDayOffset, 'days').format('MMMM D')} I wake up at {input('wakingTime', 'Waking time', '07:30', true)}.
      </p>

      <div className="toolbar">
        <span className="key -awake">awake</span>
        <span className="key -asleep">asleep</span>
        <button type="button" className="text-button" aria-expanded={ifOptions} onClick={() => setIfOptions(!ifOptions)}>{ifOptions ? 'Fewer options' : 'More options'}</button>
        <CopyLink calendar={{ formState: { ...formState, ifShowPreviousDay: true }, clickedCells, startDate, userTimezone }}/>
      </div>

      {
        ifOptions &&
        <div className="options">
          <p>
            I need {input('paddingTop', 'Hours after waking up')} h to wake up properly and {input('paddingBottom', 'Hours before sleep')} h to wind down.
            <label className="checkbox"><input type="checkbox" name="hidePaddingHours" checked={formState.hidePaddingHours} onChange={onChange}/> Leave them empty</label>
          </p>
          <p>
            Show {input('daysToGenerate', 'Days to show')} days, from {input('hideMorningHours', 'First hour to show', '0')} to {input('hideEveningHours', 'Last hour to show', '23')} o'clock, in UTC {input('displayTimezone', 'Timezone', `${userTimezone >= 0 ? '+' : '−'}${Math.abs(userTimezone)}`)}.
            <label className="checkbox"><input type="checkbox" name="shouldColorNightHours" checked={formState.shouldColorNightHours} onChange={onChange}/> Highlight 00:00 to 06:00</label>
          </p>
        </div>
      }

      <Timeline
        formState={formState} nOfHoursAwake={nOfHoursAwake} nOfHoursInDay={nOfHoursInDay}
        startDate={startDate} now={now} clickedCells={clickedCells} setClickedCells={setClickedCells}
      />
    </section>
  );
};

export default MyCalendar;
