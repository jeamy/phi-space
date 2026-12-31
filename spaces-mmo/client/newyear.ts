// When there are fireworks over the islands (client/Fireworks.tsx): on New Year's Eve and New Year's Day, by the clock of the people who play
// here (Europe/Berlin), so everybody sees them at the same moment. Pure but for the page's address: `#feuerwerk` shows them at any time.
export type Show = { /** The great one at midnight. */ grand: boolean; /** The year to wish for, during it. */ year?: number; /** Seconds to midnight, in the last ten. */ countdown?: number };

const BERLIN = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });
/** The show at `ms`, or none: on the 31st three minutes at every full hour from 17:00, from 22:00 at every quarter; twenty at midnight;
 *  on the 1st at 1:00 and from 17:00 to 21:00 for whoever slept. */
export function showAt(ms: number): Show | null {
	const p = Object.fromEntries(BERLIN.formatToParts(ms).map((x) => [x.type, Number(x.value)])) as Record<string, number>;
	const { month, day, hour, minute, second, year } = p as { month: number; day: number; hour: number; minute: number; second: number; year: number };
	if (month === 12 && day === 31) {
		if (hour === 23 && minute === 59 && second >= 50) return { grand: false, countdown: 60 - second };
		if (hour >= 17 && minute < 3) return { grand: false };
		if (hour >= 22 && minute % 15 < 3) return { grand: false };
	}
	if (month === 1 && day === 1) {
		if (hour === 0 && minute < 20) return { grand: true, year };
		if ((hour === 1 || (hour >= 17 && hour <= 21)) && minute < 3) return { grand: false };
	}
	return null;
}
let at = 0, last: Show | null = null;
/** The show now, worked out once a second (the 3D view asks every frame). */
export function showNow(): Show | null {
	const now = Date.now();
	if (Math.abs(now - at) >= 500) { at = now; last = typeof location !== "undefined" && location.hash === "#feuerwerk" ? { grand: true, year: new Date(now + 40 * 86_400_000).getFullYear() } : showAt(now); }
	return last;
}
