import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

const source = await readFile(new URL("../src/lib/games.js", import.meta.url), "utf8");
const { gameInfo, defaultGame, games } = await import(
  `data:text/javascript;base64,${Buffer.from(source).toString("base64")}`
);

test("known game has short name, full name and format", () => {
  assert.deepEqual(gameInfo("cs2"), { short: "CS2", name: "Counter-Strike 2", format: "5×5" });
  assert.equal(gameInfo(defaultGame).short, "CS2");
});

test("unknown game is shown as is instead of pretending to be CS2", () => {
  assert.deepEqual(gameInfo("chess"), { short: "chess", name: "chess", format: "" });
  assert.deepEqual(gameInfo(undefined), { short: "", name: "", format: "" });
});

test("every game the backend accepts has a name for the pages", () => {
  // коды совпадают с GameCode в backend/app/schemas/tournament.py
  assert.deepEqual(Object.keys(games), ["cs2", "dota2", "valorant", "lol"]);
  for (const info of Object.values(games)) {
    assert.ok(info.short && info.name && info.format);
  }
  assert.equal(gameInfo("lol").name, "League of Legends");
});
