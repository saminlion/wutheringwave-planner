// Keep lifecycle status intact for badges, completion and the calendar.
export function eventGroup(event) {
  return event.status === 'ongoing' && event.end === null ? 'always' : event.status;
}
