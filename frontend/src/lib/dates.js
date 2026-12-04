// Даты и числа для карточек турниров. Время всегда московское: так его вводит организатор.
const zone = "Europe/Moscow";

function parts(value, options) {
  const result = {};
  for (const part of new Intl.DateTimeFormat("ru-RU", { timeZone: zone, ...options }).formatToParts(
    new Date(value),
  )) {
    result[part.type] = part.value;
  }
  return result;
}

// { day: "14", month: "ноября", weekday: "сб", weekdayLong: "суббота", time: "19:00" }
export function moscowDate(value) {
  const { day, month } = parts(value, { day: "numeric", month: "long" });
  const { weekday } = parts(value, { weekday: "short" });
  const { weekday: weekdayLong } = parts(value, { weekday: "long" });
  const { hour, minute } = parts(value, { hour: "2-digit", minute: "2-digit", hour12: false });
  return { day, month, weekday, weekdayLong, time: `${hour}:${minute}` };
}

// Для ограничений input[type=date], независимо от часового пояса компьютера.
export function moscowInputDate(value) {
  const { year, month, day } = parts(value, { year: "numeric", month: "2-digit", day: "2-digit" });
  return `${year}-${month}-${day}`;
}

export function latestTournamentStart(now = new Date()) {
  const latest = new Date(now);
  // Считаем в UTC, как backend; 29 февраля зажимаем до последнего дня февраля.
  latest.setUTCDate(1);
  latest.setUTCFullYear(latest.getUTCFullYear() + 2);
  const lastDay = new Date(
    Date.UTC(latest.getUTCFullYear(), latest.getUTCMonth() + 1, 0),
  ).getUTCDate();
  latest.setUTCDate(Math.min(now.getUTCDate(), lastDay));
  return latest;
}

export function tournamentStartError(value, now = new Date()) {
  if (!Number.isFinite(value.getTime()) || value <= now)
    return "Укажите будущую дату и время начала";
  if (value > latestTournamentStart(now))
    return "Турнир можно запланировать не более чем на два года вперёд";
  return "";
}

// Номер дня по московскому календарю: разница между ними — сколько дней до события
function moscowDayNumber(value) {
  const { year, month, day } = parts(value, { year: "numeric", month: "numeric", day: "numeric" });
  return Date.UTC(Number(year), Number(month) - 1, Number(day)) / 86_400_000;
}

export function daysUntil(value, now = new Date()) {
  return moscowDayNumber(value) - moscowDayNumber(now);
}

// plural(3, ["день", "дня", "дней"]) → "дня"
export function plural(count, [one, few, many]) {
  const n = Math.abs(count) % 100;
  if (n >= 11 && n <= 14) return many;
  if (n % 10 === 1) return one;
  if (n % 10 >= 2 && n % 10 <= 4) return few;
  return many;
}

// «сегодня», «завтра», «через 3 дня»; для прошедшей даты — null
export function startsIn(value, now = new Date()) {
  const days = daysUntil(value, now);
  if (days < 0) return null;
  if (days === 0) return "сегодня";
  if (days === 1) return "завтра";
  return `через ${days} ${plural(days, ["день", "дня", "дней"])}`;
}

// «7 ноября, 19:00 МСК»
export function shortDate(value) {
  const { day, month, time } = moscowDate(value);
  return `${day} ${month}, ${time} МСК`;
}
