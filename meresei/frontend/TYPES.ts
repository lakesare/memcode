interface FormState {
  nOfHoursAwake: string;
  nOfHoursInDay: string;
  nOfMinutesInDay: string;
  wakingTime: string;
  wakingDayOffset: number;
  paddingTop: string;
  paddingBottom: string;
  daysToGenerate: string;
  displayTimezone: number | undefined;
  hideMorningHours: string;
  hideEveningHours: string;
  hidePaddingHours: boolean;
  shouldColorNightHours: boolean;
  ifShowPreviousDay?: boolean;
}

interface Event {
  dateSlotId: number;
  timeSlotId: number;
  type: string;
  text?: string;
  isPartial?: string
}

interface DateSlot {
  moment: moment.Moment;
  id: number;
}

interface TimeSlot {
  id: number;
}

interface Cell {
  timeSlotId: number;
  dateSlotId: number;
  ifFree?: boolean;
}

interface Session {
  token: string;
  email: string;
}

interface WakeUp {
  id: number;
  wokeUpAt: string;
}

type Phase = 'morning' | 'day' | 'evening' | 'night';

interface PersonalTime {
  phase: Phase;
  ifAwake: boolean;
  ifPredicted: boolean;
  wokeUpAt: Date;
  sleepAt: Date;
  wakeUpAt: Date;
  hoursIntoDay: number;
  hoursAsleep: number;
  hoursLeft: number;
  progress: number;
}

interface SharedCalendar {
  formState: FormState;
  clickedCells: Cell[];
  startDate: string;
  userTimezone: number;
}

export type { FormState, Event, DateSlot, TimeSlot, Cell, Session, WakeUp, SharedCalendar, Phase, PersonalTime };