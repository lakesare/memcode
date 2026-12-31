import React from 'react';
import { FormState, Event, DateSlot, TimeSlot, Cell } from '../../../TYPES';

interface TdProps {
  hoveredCell: Cell | null;
  setHoveredCell: React.Dispatch<React.SetStateAction<Cell | null>>;

  clickedCells: Cell[];
  onCellClick: (cell: Cell) => void;

  timeSlot: TimeSlot;
  dateSlot: DateSlot;

  formState: FormState;
  events: Event[];
}

const Td = ({ hoveredCell, setHoveredCell, clickedCells, onCellClick, timeSlot, dateSlot, formState, events }: TdProps) => {
  const event = events.find((e) => e.dateSlotId === dateSlot.id && e.timeSlotId === timeSlot.id);
  const clickedCell = clickedCells.find((cell) => cell.dateSlotId === dateSlot.id && cell.timeSlotId === timeSlot.id);
  const ifAwake = event?.type === "awake";

  const slot       = dateSlot.id * 24 + timeSlot.id;
  const ifKnown    = events.length > 0 && slot >= events[0].dateSlotId * 24 + events[0].timeSlotId;
  const kind       = clickedCell && clickedCell.ifFree === false ? 'busy' : ifKnown && !event && !clickedCell ? 'asleep' : '';

  const renderEvent = () => {
    if (clickedCell) {
      const ifFree = clickedCell.ifFree === undefined ? !ifAwake : clickedCell.ifFree;
      return ifFree ? <div className="event -awake"/> : null;
    } else if (event && (ifAwake || !formState.hidePaddingHours)) {
      return <div className={`event -${event.type} ${event.isPartial ? `-partial-${event.isPartial}` : ''}`}>
        {/* {event.text && parseFloat(event.text).toFixed(2)} */}
      </div>;
    } else {
      return null;
    }
  }

  return <td
    onMouseEnter={() => setHoveredCell({ timeSlotId: timeSlot.id, dateSlotId: dateSlot.id + 1 })} 
    onMouseLeave={() => setHoveredCell(null)}
    className={`${kind} ${hoveredCell?.timeSlotId === timeSlot.id || hoveredCell?.dateSlotId === dateSlot.id + 1 ? 'hovered' : ''}`}
    onClick={() => onCellClick({ timeSlotId: timeSlot.id, dateSlotId: dateSlot.id, ifFree: !ifAwake })}
  >
    {renderEvent()}
  </td>
}

export default Td;