//! The trade ship and the winter store as pure functions of the real time and the world definition (`shared/tradeship.ts`):
//! days and weeks in Central European time with its summer time, where the ship calls when, what it seeks, what both pay.
use phi_json::Json;

use crate::j;

const DAY: f64 = 86_400_000.0;
const HOUR: f64 = 3_600_000.0;

/// Days since 1970-01-01 of a date (month from 1).
fn days_from_civil(y: i64, m: i64, d: i64) -> i64 {
	let y = if m <= 2 { y - 1 } else { y };
	let era = y.div_euclid(400);
	let yoe = y - era * 400;
	let doy = (153 * (if m > 2 { m - 3 } else { m + 9 }) + 2) / 5 + d - 1;
	era * 146_097 + yoe * 365 + yoe / 4 - yoe / 100 + doy - 719_468
}
/// The UTC year of a day since 1970-01-01.
fn year_of(day: i64) -> i64 {
	let mut y = 1970 + day.div_euclid(366);
	while days_from_civil(y + 1, 1, 1) <= day { y += 1; }
	while days_from_civil(y, 1, 1) > day { y -= 1; }
	y
}
/// The last Sunday of a month of 31 days, 01:00 UTC.
fn turn(year: i64, month: i64) -> f64 {
	let last = days_from_civil(year, month, 31);
	(last - (last + 4).rem_euclid(7)) as f64 * DAY + HOUR
}

/// A day in Central European time: its number since 1970-01-01, the weekday (0 Monday) and the week.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Day { pub day: f64, pub weekday: f64, pub week: f64 }
/// `dayOf`.
pub fn day_of(ms: f64) -> Day {
	let year = year_of((ms / DAY).floor() as i64);
	let summer = ms >= turn(year, 3) && ms < turn(year, 10);
	let day = ((ms + if summer { 2.0 } else { 1.0 } * HOUR) / DAY).floor();
	Day { day, weekday: (day + 3.0) % 7.0, week: ((day + 3.0) / 7.0).floor() }
}
/// `WEEKDAYS`.
pub const WEEKDAYS: [&str; 7] = ["Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag", "Sonntag"];

/// The ship's next call at a market.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Call { pub in_days: f64, pub week: f64, pub weekday: f64 }
/// `nextCall`.
pub fn next_call(d: &Json, room: &str, ms: f64) -> Option<Call> {
	let weekday = j::n(j::by(j::a(d, "calls"), "room", room)?, "weekday");
	let now = day_of(ms);
	let in_days = (weekday - now.weekday + 7.0) % 7.0;
	Some(Call { in_days, week: now.week + if now.weekday + in_days >= 7.0 { 1.0 } else { 0.0 }, weekday })
}
/// `wantsAt`.
pub fn wants_at(d: &Json, room: &str, week: f64) -> Vec<String> {
	let wants = j::strs(j::a(d, "wants"));
	let i = j::a(d, "calls").iter().position(|c| j::s(c, "room") == room).map_or(-1.0, |i| i as f64);
	let wanted = j::n(d, "wanted");
	(0..(wanted as usize).min(wants.len())).map(|k| wants[((week * wanted + i * 5.0 + k as f64) % wants.len() as f64) as usize].to_owned()).collect()
}
/// `basePrice`.
pub fn base_price(w: &Json, proto: &str) -> f64 {
	j::no(j::at(j::at(w, "depot"), "prices"), proto).or_else(|| j::no(j::at(j::at(w, "shop"), "prices"), proto)).unwrap_or(0.0)
}
/// `payFor`.
pub fn pay_for(base: f64, share: f64, full: f64, late: f64, had: f64, n: f64) -> f64 {
	let sum = |k: f64| (base * share * (k.min(full) + late * 0f64.max(k - full))).floor();
	sum(had + n) - sum(had)
}

#[cfg(test)]
mod tests {
	use super::*;

	// the same dates as tests/depot.test.ts
	#[test]
	fn days_of_central_europe() {
		for (ms, weekday) in [(1_774_745_999_000.0, 6.0), (1_774_821_599_000.0, 6.0), (1_774_821_600_000.0, 0.0), (1_792_969_199_000.0, 6.0), (1_792_969_200_000.0, 0.0), (1_798_286_400_000.0, 5.0)] { assert_eq!(day_of(ms).weekday, weekday, "{ms}"); }
	}
	#[test]
	fn what_they_pay() {
		assert_eq!(pay_for(2.0, 0.5, 100.0, 0.5, 0.0, 100.0), 100.0);
		assert_eq!(pay_for(2.0, 1.0, 50.0, 0.5, 0.0, 100.0), 150.0);
		assert_eq!(pay_for(2.0, 1.5, 50.0, 0.5, 0.0, 100.0), 225.0);
		assert_eq!(pay_for(23.0, 0.5, 100.0, 0.5, 0.0, 10.0), 115.0);
		assert_eq!((0..10).map(|had| pay_for(1.0, 0.5, 100.0, 0.5, f64::from(had), 1.0)).sum::<f64>(), 5.0);
	}
}
