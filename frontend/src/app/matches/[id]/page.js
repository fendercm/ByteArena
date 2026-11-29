"use client";

import Link from "next/link";
import { use, useEffect, useState } from "react";
import { LoadError, NotFound } from "@/components/PageMessage";
import TeamAvatar from "@/components/TeamAvatar";
import { api } from "@/lib/api";
import { emptySlotLabel, roundName } from "@/lib/bracket";
import { shortDate } from "@/lib/dates";
import "@/app/profiles.css";

const statuses = { scheduled: "Запланирован", live: "Идёт", finished: "Завершён" };
const roles = { captain: "Капитан", main: "Основной", sub: "Запасной" };

function Side({ team, match, index, matches, bye }) {
  if (!team)
    return (
      <div className="versus-side versus-side-empty">
        <span className="avatar avatar-lg avatar-dashed" aria-hidden="true">
          ?
        </span>
        <span className="versus-name">
          {bye ? "Проход без игры" : emptySlotLabel(match, index, matches)}
        </span>
      </div>
    );
  const winner = match.winner_id === team.id;
  const loser = match.status === "finished" && !winner;
  return (
    <Link href={`/teams/${team.id}`} className={`versus-side${loser ? " is-loser" : ""}`}>
      <TeamAvatar name={team.name} size="lg" accent={winner} />
      <span className="versus-name">{team.name}</span>
      {winner && <span className="result-chip result-win">Победитель</span>}
      {loser && <span className="result-chip">Выбыли</span>}
    </Link>
  );
}

function Roster({ team }) {
  return (
    <section className="panel roster-panel" aria-labelledby={`roster-${team.id}`}>
      <div className="roster-panel-head">
        <h2 id={`roster-${team.id}`}>{team.name}</h2>
        <span className="muted">Состав на матч</span>
      </div>
      <ul className="line-list">
        {team.members.map((member, index) => {
          const content = (
            <>
              <TeamAvatar
                name={member.nickname}
                size="sm"
                accent={member.role === "captain"}
                dashed={member.user_id == null}
              />
              <span className="line-list-name">
                {member.nickname}
                {member.user_id == null && <span className="offline-tag">не на сайте</span>}
              </span>
              {member.role === "captain" ? (
                <span className="role-chip">Капитан</span>
              ) : (
                <span className="muted">{roles[member.role]}</span>
              )}
            </>
          );
          return (
            <li key={`${member.user_id ?? member.nickname}-${index}`}>
              {member.user_id != null ? (
                <Link href={`/users/${member.user_id}`} className="line-list-row">
                  {content}
                </Link>
              ) : (
                <div className="line-list-row">{content}</div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export default function MatchPage({ params }) {
  const { id } = use(params);
  const [match, setMatch] = useState(null);
  const [tournament, setTournament] = useState(null);
  const [error, setError] = useState(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setMatch(null);
    setTournament(null);
    setError(null);
    api.getMatch(id, controller.signal).then(
      (data) => {
        if (controller.signal.aborted) return;
        setMatch(data);
        // турнир нужен для названия, раундов и следующего матча; без него страница всё равно работает
        api.getTournament(data.tournament_id, controller.signal).then(
          (info) => !controller.signal.aborted && setTournament(info),
          () => {},
        );
      },
      (err) => {
        if (!controller.signal.aborted) setError(err);
      },
    );
    return () => controller.abort();
  }, [id, attempt]);

  if (error)
    return error.status === 404 ? (
      <NotFound title="Матч не найден" />
    ) : (
      <LoadError title="Не удалось загрузить матч" onRetry={() => setAttempt((n) => n + 1)} />
    );
  if (!match) return <p role="status">Загружаем матч…</p>;

  const matches = tournament?.matches ?? [match];
  const total = tournament ? Math.max(...tournament.matches.map((item) => item.round)) : null;
  const round = total ? roundName(match.round, total) : `Раунд ${match.round}`;
  const bye = match.status === "finished" && (!match.team1 || !match.team2);
  const next = tournament?.matches.find((item) => item.id === match.next_match_id);
  const names = new Map((tournament?.teams ?? []).map((team) => [team.id, team.name]));
  const title = [match.team1?.name, match.team2?.name].filter(Boolean).join(" против ");

  return (
    <section className="profile-page">
      <nav className="crumbs" aria-label="Путь">
        <Link className="back-link" href={`/tournaments/${match.tournament_id}`}>
          ← {tournament?.title ?? "К турниру"}
        </Link>
        <span aria-hidden="true">/</span>
        <span>
          {round} · пара {match.position}
        </span>
      </nav>

      <section className="versus" aria-labelledby="match-title">
        <h1 id="match-title" className="sr-only">
          Матч {title || `${match.round}.${match.position}`}
        </h1>
        <div className="versus-meta">
          <span className={`badge badge-${match.status === "finished" ? "finished" : "running"}`}>
            {statuses[match.status] ?? match.status}
          </span>
          <span>
            Матч {match.round}.{match.position}
            {match.scheduled_at && ` · ${shortDate(match.scheduled_at)}`}
          </span>
        </div>
        <div className="versus-grid">
          <Side team={match.team1} match={match} index={0} matches={matches} bye={bye} />
          <p
            className="versus-score"
            aria-label={
              match.score1 != null ? `Счёт ${match.score1} : ${match.score2}` : "Счёта пока нет"
            }
          >
            <span className={match.winner_id === match.team2?.id ? "is-dim" : undefined}>
              {match.score1 ?? "—"}
            </span>
            <span className="versus-colon" aria-hidden="true">
              :
            </span>
            <span className={match.winner_id === match.team1?.id ? "is-dim" : undefined}>
              {match.score2 ?? "—"}
            </span>
          </p>
          <Side team={match.team2} match={match} index={1} matches={matches} bye={bye} />
        </div>
        {bye && (
          <p className="soft versus-note">
            Соперника в этой паре не было — команда сразу проходит во второй раунд.
          </p>
        )}
      </section>

      {(match.team1 || match.team2) && (
        <div className="roster-grid">
          {match.team1 && <Roster team={match.team1} />}
          {match.team2 && <Roster team={match.team2} />}
        </div>
      )}

      {next && (
        <Link href={`/matches/${next.id}`} className="next-match">
          <span className="next-match-text">
            <span className="eyebrow">
              Дальше по сетке · {roundName(next.round, total).toLowerCase()}
            </span>
            <strong>
              {[next.team1_id, next.team2_id]
                .map((teamId) => (teamId ? names.get(teamId) : "Ожидает соперника"))
                .join(" — ")}
            </strong>
            <span className="soft">
              {next.scheduled_at ? shortDate(next.scheduled_at) : "Время уточняется"}
            </span>
          </span>
          <span className="pill-action">Следующий матч →</span>
        </Link>
      )}
    </section>
  );
}
