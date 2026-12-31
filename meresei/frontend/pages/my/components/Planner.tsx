import React, { useState } from 'react';
import moment from 'moment';
import { Cell, FormState } from '../../../TYPES';
import Calendar from '../../../components/Calendar';
import CopyLink from '../../home/components/CopyLink';
import NumberInput from './NumberInput';

interface PlannerProps {
  formState: FormState;
  setFormState: React.Dispatch<React.SetStateAction<FormState>>;
  startDate: string;
  clickedCells: Cell[];
  setClickedCells: React.Dispatch<React.SetStateAction<Cell[]>>;
}

const storageKey = 'mereseiPlannerOptionsOpen';

const Planner: React.FC<PlannerProps> = ({ formState, setFormState, startDate, clickedCells, setClickedCells }) => {
  const userTimezone = moment().utcOffset() / 60;

  const [ifOpen, setIfOpen] = useState(() => {
    try { return localStorage.getItem(storageKey) === 'yes'; } catch { return false; }
  });
  const toggle = () => {
    try { localStorage.setItem(storageKey, ifOpen ? 'no' : 'yes'); } catch {}
    setIfOpen(!ifOpen);
  };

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
    <section className="planner">
      <h2>When you'll be awake</h2>

      <div className="sentences">
        <p>
          My day is {input('nOfHoursInDay', 'Hours in your day')} h {input('nOfMinutesInDay', 'Minutes in your day')} min long, and I'm awake for {input('nOfHoursAwake', 'Hours awake')} h of it.
          {' '}On {moment(startDate).add(formState.wakingDayOffset, 'days').format('MMMM D')} I wake up at {input('wakingTime', 'Waking time', '07:30', true)}.
        </p>
        {
          ifOpen && <>
            <p>
              I need {input('paddingTop', 'Hours after waking up')} h to wake up properly and {input('paddingBottom', 'Hours before sleep')} h to wind down.
              <label className="checkbox"><input type="checkbox" name="hidePaddingHours" checked={formState.hidePaddingHours} onChange={onChange}/> Leave them empty</label>
            </p>
            <p>
              Show {input('daysToGenerate', 'Days to show')} days, from {input('hideMorningHours', 'First hour to show', '0')} to {input('hideEveningHours', 'Last hour to show', '23')} o'clock, in UTC {input('displayTimezone', 'Timezone', `${userTimezone >= 0 ? '+' : '−'}${Math.abs(userTimezone)}`)}.
              <label className="checkbox"><input type="checkbox" name="shouldColorNightHours" checked={formState.shouldColorNightHours} onChange={onChange}/> Highlight 00:00 to 06:00</label>
            </p>
          </>
        }
        <button type="button" className="text-button" aria-expanded={ifOpen} onClick={toggle}>{ifOpen ? 'Fewer options' : 'More options'}</button>
      </div>

      <CopyLink calendar={{ formState, clickedCells, startDate, userTimezone }}/>
      <Calendar formState={formState} userTimezone={userTimezone} startDate={startDate} clickedCells={clickedCells} setClickedCells={setClickedCells}/>
    </section>
  );
};

export default Planner;
