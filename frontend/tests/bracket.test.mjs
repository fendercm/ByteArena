import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

const source = await readFile(new URL("../src/lib/bracket.js", import.meta.url), "utf8");
const { emptySlotLabel, getChampion, roundName, teamStatus, tournamentStage, nextMatch, inRound } =
  await import(`data:text/javascript;base64,${Buffer.from(source).toString("base64")}`);

test("empty slots use source round.position, never database IDs or input order", () => {
  const final = { id: 830, round: 3, position: 1, status: "scheduled" };
  const matches = [
    { id: 905, round: 2, position: 2, next_match_id: 830 },
    final,
    { id: 490, round: 2, position: 1, next_match_id: 830 },
  ];
  assert.equal(emptySlotLabel(final, 0, matches), "Победитель матча 2.1");
  assert.equal(emptySlotLabel(final, 1, matches), "Победитель матча 2.2");
});

test("missing source links fall back to single elimination round.position", () => {
  const match = { id: 70, round: 2, position: 2, status: "scheduled" };
  assert.equal(emptySlotLabel(match, 0, []), "Победитель матча 1.3");
  assert.equal(emptySlotLabel(match, 1, []), "Победитель матча 1.4");
});

test("bye is distinct from a future participant and has no fabricated score", () => {
  const match = { round: 1, position: 1, winner_id: 5, status: "finished" };
  assert.equal(emptySlotLabel(match, 1, []), "Проход без игры");
  assert.equal(emptySlotLabel({ ...match, status: "scheduled" }, 1, []), "Участник не определён");
});

const tournament = {
  status: "finished",
  teams: [
    { id: 5, name: "Champions" },
    { id: 9, name: "Semi winners" },
  ],
  matches: [
    { round: 3, status: "finished", next_match_id: null, winner_id: 5 },
    { round: 1, status: "finished", next_match_id: 410, winner_id: 9 },
  ],
};

test("champion comes from the final rather than the last match in the response", () => {
  assert.deepEqual(getChampion(tournament), { id: 5, name: "Champions" });
});

test("champion is not announced for running or unfinished tournaments", () => {
  assert.equal(getChampion({ ...tournament, status: "running" }), null);
  assert.equal(getChampion({ ...tournament, matches: [] }), null);
  assert.equal(
    getChampion({
      ...tournament,
      matches: [{ round: 3, status: "scheduled", next_match_id: null, winner_id: null }],
    }),
    null,
  );
});

test("missing team name still retains the champion's correct team link ID", () => {
  assert.deepEqual(getChampion({ ...tournament, teams: [] }), { id: 5, name: "Команда #5" });
});

test("round names count from the final", () => {
  // 16 команд: 4 раунда
  assert.deepEqual(
    [1, 2, 3, 4].map((round) => roundName(round, 4)),
    ["1/8 финала", "1/4 финала", "Полуфинал", "Финал"],
  );
  // 4 команды: полуфинал и финал; 2 команды: сразу финал
  assert.deepEqual([roundName(1, 2), roundName(2, 2)], ["Полуфинал", "Финал"]);
  assert.equal(roundName(1, 1), "Финал");
});

// Сетка на 4 команды (id 1–4): полуфиналы 1.1 и 1.2, финал 2.1
const semis = (overrides = {}) =>
  [
    {
      id: 11,
      round: 1,
      position: 1,
      team1_id: 1,
      team2_id: 2,
      winner_id: null,
      status: "scheduled",
    },
    {
      id: 12,
      round: 1,
      position: 2,
      team1_id: 3,
      team2_id: 4,
      winner_id: null,
      status: "scheduled",
    },
    {
      id: 21,
      round: 2,
      position: 1,
      team1_id: null,
      team2_id: null,
      winner_id: null,
      status: "scheduled",
    },
  ].map((match) => ({ ...match, ...overrides[match.id] }));

test("team status follows the team through the bracket", () => {
  let matches = semis();
  assert.equal(teamStatus(1, matches).label, "Играют в полуфинале");
  assert.equal(teamStatus(99, matches), null);

  matches = semis({
    11: { winner_id: 1, status: "finished" },
    21: { team1_id: 1 },
  });
  assert.deepEqual(teamStatus(1, matches), { kind: "playing", round: 2, label: "Играют в финале" });
  assert.deepEqual(teamStatus(2, matches), {
    kind: "eliminated",
    round: 1,
    label: "Выбыли в полуфинале",
  });

  matches = semis({
    11: { winner_id: 1, status: "finished" },
    12: { winner_id: 4, status: "finished" },
    21: { team1_id: 1, team2_id: 4, winner_id: 4, status: "finished" },
  });
  assert.equal(teamStatus(4, matches).kind, "champion");
  assert.equal(teamStatus(1, matches).label, "Финалист");
});

test("elimination round is named from the final in bigger brackets", () => {
  const matches = [
    { round: 1, team1_id: 1, team2_id: 2, winner_id: 2, status: "finished" },
    { round: 2, team1_id: 2, team2_id: null, winner_id: null, status: "scheduled" },
    { round: 3, team1_id: null, team2_id: null, winner_id: null, status: "scheduled" },
  ];
  assert.equal(teamStatus(1, matches).label, "Выбыли в 1/4 финала");
});

test("bye winner is already playing in the second round", () => {
  const matches = [
    { round: 1, team1_id: 5, team2_id: null, winner_id: 5, status: "finished" },
    { round: 2, team1_id: 5, team2_id: null, winner_id: null, status: "scheduled" },
  ];
  assert.equal(teamStatus(5, matches).label, "Играют в финале");
});

test("tournament stage is the earliest round with unplayed matches", () => {
  assert.equal(tournamentStage({ status: "registration", matches: [] }), null);
  assert.deepEqual(tournamentStage({ status: "running", matches: semis() }), {
    round: 1,
    label: "Полуфинал",
  });
  const finalLeft = semis({
    11: { winner_id: 1, status: "finished" },
    12: { winner_id: 4, status: "finished" },
  });
  assert.equal(tournamentStage({ status: "running", matches: finalLeft }).label, "Финал");
  assert.equal(
    tournamentStage({ status: "finished", matches: finalLeft }).label,
    "Турнир завершён",
  );
});

test("next match of a team, with the opponent when known", () => {
  assert.deepEqual(nextMatch(3, semis()), { match: semis()[1], opponentId: 4 });

  const waiting = semis({ 11: { winner_id: 1, status: "finished" }, 21: { team1_id: 1 } });
  assert.deepEqual(nextMatch(1, waiting), { match: waiting[2], opponentId: null });
  assert.equal(nextMatch(2, waiting), null); // выбыли
  assert.equal(nextMatch(99, waiting), null); // не в сетке
});

test("round with a preposition for profile results", () => {
  assert.deepEqual(
    [1, 2, 3].map((round) => inRound(round, 3)),
    ["в 1/4 финала", "в полуфинале", "в финале"],
  );
});
