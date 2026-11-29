import Link from "next/link";
import { emptySlotLabel, roundName } from "@/lib/bracket";
import { moscowDate } from "@/lib/dates";
import "./tournament-matches.css";

// Высота одной пары первого раунда; столбцы остальных раундов той же высоты,
// матчи в них стоят по центру своих пар — так линии сетки сходятся ровно
const SLOT = 130;

function matchState(match) {
  if (match.status === "finished") return "Завершён";
  if (match.status === "live") return "Идёт";
  if (match.scheduled_at) {
    const { day, month, time } = moscowDate(match.scheduled_at);
    return `${day} ${month.slice(0, 3)}, ${time}`;
  }
  return match.team1_id && match.team2_id ? "Не сыгран" : "Ждёт соперников";
}

function TeamLine({ match, index, matches, teamName }) {
  const id = index === 0 ? match.team1_id : match.team2_id;
  const score = index === 0 ? match.score1 : match.score2;
  const winner = id != null && id === match.winner_id;
  const loser = match.status === "finished" && id != null && !winner;
  const classes = ["bracket-team"];
  if (winner) classes.push("bracket-winner");
  if (loser || id == null) classes.push("bracket-muted");
  return (
    <span className={classes.join(" ")}>
      <span className="bracket-team-name">
        {winner && <span className="bracket-winner-bar" aria-hidden="true" />}
        {id == null ? emptySlotLabel(match, index, matches) : teamName(id)}
        {winner && <span className="sr-only"> — победитель</span>}
      </span>
      <span>{score ?? "—"}</span>
    </span>
  );
}

export default function TournamentMatches({ tournament }) {
  const matches = [...tournament.matches].sort(
    (a, b) => a.round - b.round || a.position - b.position,
  );
  if (!matches.length)
    return <p className="bracket-empty">Сетка появится, когда организатор запустит турнир</p>;
  const rounds = [...new Set(matches.map((match) => match.round))];
  const total = rounds.at(-1);
  const height = matches.filter((match) => match.round === rounds[0]).length * SLOT;
  const names = new Map(tournament.teams.map((team) => [team.id, team.name]));
  const teamName = (id) => names.get(id) ?? `Команда #${id}`;

  return (
    <div className="bracket-scroll" role="region" aria-label="Турнирная сетка" tabIndex={0}>
      <div className="bracket">
        {rounds.map((round, column) => {
          const inRound = matches.filter((match) => match.round === round);
          const pairs = Math.floor(inRound.length / 2);
          return (
            <div key={round} className="bracket-column-group">
              <section className="bracket-round" aria-label={roundName(round, total)}>
                <h3 className="bracket-round-title">{roundName(round, total)}</h3>
                <div className="bracket-round-matches" style={{ height }}>
                  {inRound.map((match) => {
                    const empty = match.team1_id == null && match.team2_id == null;
                    return (
                      <Link
                        key={match.id}
                        href={`/matches/${match.id}`}
                        className={`bracket-match${empty ? " bracket-match-empty" : ""}`}
                      >
                        <span className="bracket-match-head">
                          <span>
                            {round === total ? "Финал" : `Матч ${match.round}.${match.position}`}
                          </span>
                          <span className={match.status === "live" ? "bracket-live" : undefined}>
                            {matchState(match)}
                          </span>
                        </span>
                        {[0, 1].map((index) => (
                          <TeamLine
                            key={index}
                            match={match}
                            index={index}
                            matches={matches}
                            teamName={teamName}
                          />
                        ))}
                      </Link>
                    );
                  })}
                </div>
              </section>
              {column < rounds.length - 1 && (
                <div className="bracket-links" style={{ height }} aria-hidden="true">
                  {Array.from({ length: pairs }, (_, pair) => (
                    <span key={pair}>
                      <span
                        className="bracket-link-pair"
                        style={{
                          top: ((2 * pair + 0.5) * height) / inRound.length,
                          height: height / inRound.length,
                        }}
                      />
                      <span
                        className="bracket-link-out"
                        style={{ top: ((2 * pair + 1) * height) / inRound.length - 1 }}
                      />
                    </span>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
