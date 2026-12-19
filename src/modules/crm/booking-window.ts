/** Students book and cancel up to this many hours before the start. */
export const bookingCutoffHours = 12;
export function bookingWindowClosed(startsAt: string, now = Date.now()) {
  return Date.parse(startsAt) - bookingCutoffHours * 3_600_000 <= now;
}
