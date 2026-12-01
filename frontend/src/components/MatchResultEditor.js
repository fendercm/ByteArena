"use client";

import { useState } from "react";
import { api } from "@/lib/api";
import { emptySlotLabel, roundName } from "@/lib/bracket";
import { shortDate } from "@/lib/dates";

function parseScore(value) {
  if (value === "" || value == null) return null;
  const number = Number(value);
  return Number.isInteger(number) && number >= 0 ? number : NaN;
}

// «Blue Vipers против победителя матча 1.4» или «Победители матчей 2.1 и 2.2»
function waitingText(match, matches, teamName) {
  const sides = [0, 1].map((index) => {
    const id = index === 0 ? match.team1_id : match.team2_id;
    return id ? { name: teamName(id) } : { from: emptySlotLabel(match, index, matches) };
  });
  const source = (side) => side.from.match(/\d+\.\d+/)?.[0];
  if (sides.every((side) => side.from))
    return sides.every(source)
      ? `Победители матчей ${source(sides[0])} и ${source(sides[1])}`
      : "Соперники ещё не определены";
  const known = sides.find((side) => side.name).name;
  const other = sides.find((side) => side.from);
  return source(other)
    ? `${known} против победителя матча ${source(other)}`
    : `${known} ждёт соперника`;
}

// Ввод и исправление счёта по раундам. В матчах из GET /tournaments/{id} только id команд:
// названия берём из tournament.teams
export default function MatchResultEditor({ matches, teams, onUpdated }) {
  const [scores, setScores] = useState({});
  const [editing, setEditing] = useState({});
  const [busyId, setBusyId] = useState(null);
  const [errors, setErrors] = useState({});
  const names = new Map(teams.map((team) => [team.id, team.name]));
  const teamName = (id) => names.get(id) ?? `Команда #${id}`;
  const ordered = [...matches].sort((a, b) => a.round - b.round || a.position - b.position);
  const rounds = [...new Set(ordered.map((match) => match.round))];
  const total = rounds.at(-1);
  const byId = new Map(ordered.map((match) => [match.id, match]));

  async function save(match, score1, score2) {
    setBusyId(match.id);
    setErrors((prev) => ({ ...prev, [match.id]: "" }));
    try {
      await api.setMatchResult(match.id, { score1, score2 });
      onUpdated(await api.getTournament(match.tournament_id));
      setEditing((prev) => ({ ...prev, [match.id]: false }));
      setScores((prev) => ({ ...prev, [match.id]: undefined }));
    } catch (error) {
      setErrors((prev) => ({ ...prev, [match.id]: error.message || "Не удалось сохранить счёт" }));
    } finally {
      setBusyId(null);
    }
  }

  // Подсказка под полями: кто пройдёт дальше и с кем сыграет
  function preview(match, score1, score2) {
    if (score1 == null || score2 == null) return null;
    if (Number.isNaN(score1) || Number.isNaN(score2))
      return { error: true, text: "Счёт — целые неотрицательные числа." };
    if (score1 === score2)
      return { error: true, text: "Ничья невозможна — у одной команды счёт должен быть больше." };
    const winner = teamName(score1 > score2 ? match.team1_id : match.team2_id);
    const next = byId.get(match.next_match_id);
    if (!next) return { text: `Победитель — ${winner}. После этого счёта турнир завершится.` };
    const otherSlot = match.position % 2 === 1 ? next.team2_id : next.team1_id;
    const where = roundName(next.round, total).toLowerCase();
    return {
      text: `Победитель — ${winner}. Команда сразу появится ${where === "финал" ? "в финале" : where === "полуфинал" ? "в полуфинале" : `в ${where}`}${otherSlot ? ` против ${teamName(otherSlot)}` : ""}.`,
    };
  }

  if (!ordered.length) return <p className="muted">Матчи ещё не созданы.</p>;

  return (
    <div className="manage-rounds">
      {rounds.map((round) => {
        const inRound = ordered.filter((match) => match.round === round);
        const playable = inRound.filter(
          (match) => !(match.status === "finished" && match.team2_id == null),
        );
        const played = playable.filter((match) => match.status === "finished").length;
        return (
          <section className="manage-round" key={round} aria-label={roundName(round, total)}>
            <div className="manage-round-head">
              <h3>{roundName(round, total)}</h3>
              {playable.length > 0 && (
                <span className="muted">
                  {played} из {playable.length} сыграно
                </span>
              )}
            </div>
            {inRound.map((match) => {
              const label = round === total ? "Финал" : `Матч ${match.round}.${match.position}`;
              const ready = match.team1_id != null && match.team2_id != null;
              const bye = !ready && match.status === "finished" && match.winner_id != null;
              const finished = match.status === "finished" && ready;
              const next = byId.get(match.next_match_id);
              const locked = next?.status === "finished";
              const open = ready && (!finished || editing[match.id]);
              const draft = scores[match.id] ?? {
                score1: match.score1 ?? "",
                score2: match.score2 ?? "",
              };
              const score1 = parseScore(draft.score1);
              const score2 = parseScore(draft.score2);
              const hint = open ? preview(match, score1, score2) : null;
              const valid = hint && !hint.error;

              if (bye)
                return (
                  <article className="manage-match is-done" key={match.id}>
                    <span className="manage-match-label">{label}</span>
                    <p>
                      <strong>{teamName(match.winner_id)}</strong>{" "}
                      <span className="muted">— проход без игры</span>
                    </p>
                  </article>
                );
              if (!ready)
                return (
                  <article className="manage-match is-waiting" key={match.id}>
                    <span className="manage-match-label">{label}</span>
                    <p>{waitingText(match, ordered, teamName)}</p>
                    <p className="muted">
                      {round === total
                        ? "После счёта финала турнир завершится сам"
                        : "Счёт можно внести, когда известны обе команды"}
                    </p>
                  </article>
                );
              if (finished && !open)
                return (
                  <article className="manage-match is-done" key={match.id}>
                    <span className="manage-match-label">{label}</span>
                    <p className="manage-score-line">
                      <strong className={match.winner_id === match.team1_id ? "" : "is-dim"}>
                        {teamName(match.team1_id)}
                      </strong>
                      <span className="manage-score">
                        {match.score1} : {match.score2}
                      </span>
                      <strong className={match.winner_id === match.team2_id ? "" : "is-dim"}>
                        {teamName(match.team2_id)}
                      </strong>
                    </p>
                    <div className="manage-match-foot">
                      <span className="saved-note">
                        Сохранено · {teamName(match.winner_id)}{" "}
                        {next ? "прошли дальше" : "— чемпион"}
                      </span>
                      {!locked && (
                        <button
                          type="button"
                          className="button button-secondary button-small"
                          onClick={() => setEditing((prev) => ({ ...prev, [match.id]: true }))}
                        >
                          Исправить
                        </button>
                      )}
                    </div>
                  </article>
                );
              return (
                <article className="manage-match is-open" key={match.id}>
                  <span className="manage-match-label">
                    {label} · {finished ? "исправление счёта" : "ждёт результата"}
                  </span>
                  {match.scheduled_at && (
                    <span className="muted">{shortDate(match.scheduled_at)}</span>
                  )}
                  <form
                    className="manage-score-form"
                    onSubmit={(event) => {
                      event.preventDefault();
                      if (valid) save(match, score1, score2);
                    }}
                  >
                    <label htmlFor={`score1-${match.id}`} className="manage-team">
                      {teamName(match.team1_id)}
                    </label>
                    <input
                      id={`score1-${match.id}`}
                      type="number"
                      inputMode="numeric"
                      min="0"
                      step="1"
                      value={draft.score1}
                      disabled={busyId === match.id}
                      onChange={(event) =>
                        setScores((prev) => ({
                          ...prev,
                          [match.id]: { ...draft, score1: event.target.value },
                        }))
                      }
                    />
                    <span aria-hidden="true" className="manage-colon">
                      :
                    </span>
                    <input
                      id={`score2-${match.id}`}
                      aria-label={`Счёт: ${teamName(match.team2_id)}`}
                      type="number"
                      inputMode="numeric"
                      min="0"
                      step="1"
                      value={draft.score2}
                      disabled={busyId === match.id}
                      onChange={(event) =>
                        setScores((prev) => ({
                          ...prev,
                          [match.id]: { ...draft, score2: event.target.value },
                        }))
                      }
                    />
                    <span className="manage-team manage-team-right">
                      {teamName(match.team2_id)}
                    </span>
                    <div className="manage-score-actions">
                      <button
                        type="submit"
                        className="button"
                        disabled={!valid || busyId === match.id}
                      >
                        {busyId === match.id ? "Сохраняем…" : "Сохранить счёт"}
                      </button>
                      {finished && (
                        <button
                          type="button"
                          className="button button-secondary"
                          onClick={() => {
                            setEditing((prev) => ({ ...prev, [match.id]: false }));
                            setScores((prev) => ({ ...prev, [match.id]: undefined }));
                          }}
                        >
                          Отмена
                        </button>
                      )}
                    </div>
                  </form>
                  {hint && (
                    <p className={hint.error ? "field-error" : "soft manage-hint"}>{hint.text}</p>
                  )}
                  {errors[match.id] && (
                    <p className="error-message" role="alert">
                      {errors[match.id]}
                    </p>
                  )}
                </article>
              );
            })}
          </section>
        );
      })}
    </div>
  );
}
