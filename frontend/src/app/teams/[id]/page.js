"use client";

import Link from "next/link";
import { use, useEffect, useState } from "react";
import { BrandMark } from "@/components/Brand";
import { LoadError, NotFound } from "@/components/PageMessage";
import TeamAvatar from "@/components/TeamAvatar";
import { api } from "@/lib/api";
import { plural, shortDate } from "@/lib/dates";
import { resultText } from "@/lib/results";
import "@/app/profiles.css";

const tournamentStatuses = {
  draft: "Черновик",
  registration: "Регистрация",
  closed: "Регистрация закрыта",
  running: "Идёт",
  finished: "Завершён",
};

function Member({ member }) {
  const offline = member.user_id == null;
  const captain = member.role === "captain";
  const content = (
    <>
      <TeamAvatar name={member.nickname} size="sm" accent={captain} dashed={offline} />
      <span className="member-text">
        <strong>{member.nickname}</strong>
        <span className={captain ? "member-role is-captain" : "member-role"}>
          {captain ? "Капитан" : member.role === "sub" ? "Запасной" : "Основной"}
          {offline && " · не на сайте"}
        </span>
      </span>
    </>
  );
  const className = `member-tile${captain ? " is-captain" : ""}${member.role === "sub" ? " is-sub" : ""}`;
  return (
    <li>
      {offline ? (
        <div className={className}>{content}</div>
      ) : (
        <Link href={`/users/${member.user_id}`} className={className}>
          {content}
        </Link>
      )}
    </li>
  );
}

function TournamentRow({ tournament }) {
  const { kind, text } = resultText(tournament);
  let badge;
  let note;
  if (tournament.application_status === "pending") {
    badge = <span className="badge badge-pending">Заявка на рассмотрении</span>;
    note = <span className="muted">Ждём решения организатора</span>;
  } else if (tournament.application_status === "rejected") {
    badge = <span className="badge badge-rejected">Заявка отклонена</span>;
    note = <span className="muted">Не участвует</span>;
  } else {
    badge = (
      <span className={`badge badge-${tournament.status}`}>
        {tournamentStatuses[tournament.status] ?? tournament.status}
      </span>
    );
    note =
      kind === "champion" ? (
        <strong className="result-champion">
          <BrandMark />
          Чемпион
        </strong>
      ) : (
        <strong className={kind === "eliminated" ? "muted" : undefined}>
          {text ?? "Заявка принята"}
        </strong>
      );
  }
  return (
    <li className="history-row">
      <div className="history-title">
        <Link href={`/tournaments/${tournament.id}`}>{tournament.title}</Link>
        <span className="muted">{shortDate(tournament.starts_at)}</span>
      </div>
      {badge}
      <span className="history-note">{note}</span>
    </li>
  );
}

export default function TeamPage({ params }) {
  const { id } = use(params);
  const [team, setTeam] = useState(null);
  const [error, setError] = useState(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setError(null);
    setTeam(null);
    api.getTeam(id, controller.signal).then(
      (data) => !controller.signal.aborted && setTeam(data),
      (err) => !controller.signal.aborted && setError(err),
    );
    return () => controller.abort();
  }, [id, attempt]);

  if (error)
    return error.status === 404 ? (
      <NotFound title="Команда не найдена" />
    ) : (
      <LoadError title="Не удалось загрузить команду" onRetry={() => setAttempt((n) => n + 1)} />
    );
  if (!team) return <p role="status">Загружаем команду…</p>;

  const main = team.members.filter((member) => member.role !== "sub");
  const subs = team.members.filter((member) => member.role === "sub");
  const played = team.tournaments.filter((t) => t.application_status === "approved");
  const titles = played.filter((t) => t.result === "champion").length;

  return (
    <section className="profile-page">
      <Link className="back-link" href="/">
        ← Все турниры
      </Link>

      <section className="identity">
        <div className="identity-main">
          <TeamAvatar name={team.name} size="xl" accent />
          <div className="identity-text">
            <p className="eyebrow">Команда</p>
            <h1 className="identity-title">{team.name}</h1>
            <Link href={`/users/${team.captain.id}`} className="identity-sub">
              Капитан · <strong>{team.captain.nickname}</strong>
            </Link>
          </div>
        </div>
        <dl className="stat-strip identity-stats">
          <div>
            <dt>Турниров</dt>
            <dd>{played.length}</dd>
          </div>
          <div>
            <dt>Титулов</dt>
            <dd className="stat-accent">{titles}</dd>
          </div>
          <div>
            <dt>Игроков</dt>
            <dd>{team.members.length}</dd>
          </div>
        </dl>
      </section>

      <section className="panel" aria-labelledby="team-roster">
        <div className="panel-title">
          <h2 id="team-roster">Основной состав</h2>
          <span className="muted">
            {main.length} {plural(main.length, ["игрок", "игрока", "игроков"])}
          </span>
        </div>
        <ul className="member-grid">
          {main.map((member, index) => (
            <Member key={`${member.user_id ?? member.nickname}-${index}`} member={member} />
          ))}
        </ul>
        <div className="panel-title panel-title-sub">
          <h2>Запасные</h2>
          <span className="muted">
            {subs.length} {plural(subs.length, ["игрок", "игрока", "игроков"])}
          </span>
        </div>
        {subs.length ? (
          <ul className="member-grid">
            {subs.map((member, index) => (
              <Member key={`${member.user_id ?? member.nickname}-${index}`} member={member} />
            ))}
          </ul>
        ) : (
          <p className="muted">Запасных нет. Их можно указать при следующей заявке на турнир.</p>
        )}
      </section>

      <section className="panel" aria-labelledby="team-history">
        <div className="panel-title">
          <h2 id="team-history">Турниры команды</h2>
          <span className="muted">{team.tournaments.length}</span>
        </div>
        {team.tournaments.length ? (
          <ul className="history">
            {team.tournaments.map((tournament) => (
              <TournamentRow key={tournament.id} tournament={tournament} />
            ))}
          </ul>
        ) : (
          <p className="muted">
            Команда ещё не играла.{" "}
            <Link className="text-link" href="/">
              Найти турнир →
            </Link>
          </p>
        )}
      </section>
    </section>
  );
}
