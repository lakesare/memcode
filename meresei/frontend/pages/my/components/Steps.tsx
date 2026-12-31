import React from 'react';
import { FormState } from '../../../TYPES';
import formatDuration from '../../../services/formatDuration';
import nOfHoursInDayToFloat from '../../../components/Calendar/services/nOfHoursInDayToFloat';
import NumberInput from './NumberInput';

interface StepsProps {
  formState: FormState;
  setFormState: React.Dispatch<React.SetStateAction<FormState>>;
  nOfWakeUps: number;
  analysis: { cycleLength: number, margin: number } | null;
}

const goal = 30;

const Steps: React.FC<StepsProps> = ({ formState, setFormState, nOfWakeUps, analysis }) => {
  const onChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;
    setFormState((prevState) => ({ ...prevState, nOfHoursAwake: value }));
  };

  const minutesFound = analysis ? Math.round(analysis.cycleLength * 60) : 0;
  const minutesUsed  = Math.round(nOfHoursInDayToFloat(formState.nOfHoursInDay, formState.nOfMinutesInDay) * 60);

  const useFound = () => setFormState((prevState) => ({
    ...prevState,
    nOfHoursInDay:   String(Math.floor(minutesFound / 60)),
    nOfMinutesInDay: String(minutesFound % 60).padStart(2, '0')
  }));

  return (
    <ol className="steps">
      <li>
        <h3>Know when you get tired</h3>
        <p>
          I get properly tired <NumberInput label="Hours awake" name="nOfHoursAwake" value={formState.nOfHoursAwake} onChange={onChange}/> hours after waking up.
        </p>
      </li>

      <li>
        <h3>Write down every wake-up</h3>
        <div className="progress" role="img" aria-label={`${nOfWakeUps} of ${goal} wake-ups`}>
          {Array.from({ length: goal }, (_, i) => <span key={i} className={i < nOfWakeUps ? '-done' : ''}/>)}
        </div>
        <p>
          {
            nOfWakeUps >= goal ?
              `${nOfWakeUps} wake-ups. That's enough to trust the result, and more keep it up to date.` :
              `${nOfWakeUps} of about ${goal}. No alarms: sleep as long as you want to.`
          }
        </p>
      </li>

      <li>
        <h3>Find out how long your day is</h3>
        {
          analysis ?
            <>
              <div className="found">{formatDuration(analysis.cycleLength)}</div>
              <p>{analysis.margin > 3 ? 'This is a first guess. A few more wake-ups will make it much better.' : `Give or take ${formatDuration(analysis.margin)}.`}</p>
              {
                Math.abs(minutesFound - minutesUsed) <= 5 ?
                  <p>Your countdown and calendar use {formatDuration(minutesUsed / 60)}.</p> :
                  <button type="button" className="main-button" onClick={useFound}>Use it instead of {formatDuration(minutesUsed / 60)}</button>
              }
            </> :
            <p>You'll see it here after 3 wake-ups within a few days.</p>
        }
      </li>
    </ol>
  );
};

export default Steps;
