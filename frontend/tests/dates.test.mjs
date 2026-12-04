import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

const source = await readFile(new URL("../src/lib/dates.js", import.meta.url), "utf8");
const {
  moscowDate,
  daysUntil,
  plural,
  startsIn,
  shortDate,
  moscowInputDate,
  latestTournamentStart,
  tournamentStartError,
} = await import(`data:text/javascript;base64,${Buffer.from(source).toString("base64")}`);

test("tournament dates allow the two-year boundary and reject later dates", () => {
  const now = new Date("2026-12-04T15:30:00Z");
  assert.equal(latestTournamentStart(now).toISOString(), "2028-12-04T15:30:00.000Z");
  assert.equal(tournamentStartError(new Date("2028-12-04T18:30:00+03:00"), now), "");
  assert.match(tournamentStartError(new Date("2028-12-04T15:30:00.001Z"), now), /два года/);
  assert.match(tournamentStartError(new Date("3000-03-12T06:59:00+03:00"), now), /два года/);
  assert.equal(now.toISOString(), "2026-12-04T15:30:00.000Z");
});

test("two calendar years clamp leap day and input bounds use Moscow dates", () => {
  const leap = new Date("2028-02-29T22:30:00Z");
  assert.equal(latestTournamentStart(leap).toISOString(), "2030-02-28T22:30:00.000Z");
  assert.equal(moscowInputDate(latestTournamentStart(leap)), "2030-03-01");
  assert.equal(moscowInputDate("2026-12-31T22:30:00Z"), "2027-01-01");
});

test("invalid and past tournament dates still fail", () => {
  const now = new Date("2026-12-04T15:30:00Z");
  for (const date of [new Date("invalid"), new Date(now), new Date("2026-12-03T15:30:00Z")]) {
    assert.match(tournamentStartError(date, now), /будущую дату/);
  }
});

test("date parts are in Moscow time", () => {
  // 16:00 UTC = 19:00 МСК, суббота 14 ноября 2026
  assert.deepEqual(moscowDate("2026-11-14T16:00:00Z"), {
    day: "14",
    month: "ноября",
    weekday: "сб",
    weekdayLong: "суббота",
    time: "19:00",
  });
  // 22:30 UTC — уже следующий день в Москве
  assert.equal(moscowDate("2026-11-14T22:30:00Z").day, "15");
  assert.equal(shortDate("2026-11-07T16:00:00Z"), "7 ноября, 19:00 МСК");
});

test("days are counted by Moscow calendar dates, not 24-hour periods", () => {
  const now = new Date("2026-11-12T20:00:00Z"); // 23:00 МСК, 12 ноября
  assert.equal(daysUntil("2026-11-12T20:30:00Z", now), 0);
  assert.equal(daysUntil("2026-11-12T21:30:00Z", now), 1); // 00:30 МСК, 13 ноября
  assert.equal(daysUntil("2026-11-14T16:00:00Z", now), 2);
});

test("relative start reads naturally", () => {
  const now = new Date("2026-11-12T09:00:00Z");
  assert.equal(startsIn("2026-11-12T16:00:00Z", now), "сегодня");
  assert.equal(startsIn("2026-11-13T16:00:00Z", now), "завтра");
  assert.equal(startsIn("2026-11-14T16:00:00Z", now), "через 2 дня");
  assert.equal(startsIn("2026-11-17T16:00:00Z", now), "через 5 дней");
  assert.equal(startsIn("2026-12-03T16:00:00Z", now), "через 21 день");
  assert.equal(startsIn("2026-11-10T16:00:00Z", now), null);
});

test("russian plural forms", () => {
  const forms = ["место", "места", "мест"];
  assert.deepEqual(
    [1, 2, 4, 5, 11, 12, 14, 21, 22, 25, 101, 111].map((n) => plural(n, forms)),
    [
      "место",
      "места",
      "места",
      "мест",
      "мест",
      "мест",
      "мест",
      "место",
      "места",
      "мест",
      "место",
      "мест",
    ],
  );
});
