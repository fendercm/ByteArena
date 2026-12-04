"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import TeamAvatar from "@/components/TeamAvatar";
import { api } from "@/lib/api";
import { discordLoginUrl } from "@/lib/auth";
import { nextMatch, roundName, teamStatus } from "@/lib/bracket";
import { plural, shortDate } from "@/lib/dates";

// Заявка вошедшего игрока на этот турнир: undefined — ещё грузим, null — заявки нет
export function useMyRegistration(tournamentId, refreshedAt) {
  const { user } = useAuth();
  const [registration, setRegistration] = useState(undefined);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    setRegistration(user ? undefined : null);
    setFailed(false);
  }, [tournamentId, user]);

  useEffect(() => {
    if (!user) return;
    const controller = new AbortController();
    setFailed(false);
    api.getMyRegistration(tournamentId, controller.signal).then(
      (data) => {
        if (!controller.signal.aborted) setRegistration(data);
      },
      (err) => {
        if (controller.signal.aborted) return;
        if (err.status === 404) setRegistration(null);
        else setFailed(true);
      },
    );
    return () => controller.abort();
  }, [tournamentId, user, attempt, refreshedAt]);

  return { registration, failed, retry: () => setAttempt((value) => value + 1) };
}

function Card({ title = "Ваше участие", badge, children }) {
  return (
    <aside className="participation" aria-labelledby="participation-title">
      <div className="participation-top">
        <h2 id="participation-title" className="eyebrow">
          {title}
        </h2>
        {badge}
      </div>
      {children}
    </aside>
  );
}

function TeamRow({ team }) {
  return (
    <Link href={`/teams/${team.id}`} className="participation-team">
      <TeamAvatar name={team.name} />
      <span>{team.name}</span>
    </Link>
  );
}

function seatsLeft(tournament) {
  const left = Math.max(tournament.max_teams - tournament.teams_count, 0);
  return `Осталось ${left} ${plural(left, ["место", "места", "мест"])} из ${tournament.max_teams}`;
}

// Команда уже в сетке: следующий матч или итог
function InBracket({ tournament, team }) {
  const status = teamStatus(team.id, tournament.matches);
  const upcoming = nextMatch(team.id, tournament.matches);
  const total = Math.max(...tournament.matches.map((match) => match.round));
  const names = new Map(tournament.teams.map((item) => [item.id, item.name]));
  const done = status && status.kind !== "playing";
  return (
    <Card
      badge={
        <span className={`badge ${done ? "badge-finished" : "badge-approved"}`}>
          {done ? status.label : "Команда в сетке"}
        </span>
      }
    >
      <TeamRow team={team} />
      {upcoming ? (
        <>
          <div className="participation-box">
            <span className="muted">
              Следующий матч · {roundName(upcoming.match.round, total).toLowerCase()}
            </span>
            <strong>
              {upcoming.opponentId
                ? `против ${names.get(upcoming.opponentId) ?? "соперника"}`
                : "Соперник ещё не определён"}
            </strong>
            <span className="soft">
              {upcoming.match.scheduled_at
                ? shortDate(upcoming.match.scheduled_at)
                : "Время уточняется"}
            </span>
          </div>
          <Link className="button participation-cta" href={`/matches/${upcoming.match.id}`}>
            Открыть матч
          </Link>
        </>
      ) : (
        <p className="soft">
          {status?.kind === "champion"
            ? "Поздравляем: ваша команда выиграла турнир!"
            : "Матчи вашей команды в этом турнире сыграны."}
        </p>
      )}
    </Card>
  );
}

export default function TournamentRegistration({ tournament, my }) {
  const { user, loading, error, refresh } = useAuth();
  const isOrganizer = user && user.id === tournament.organizer_id;
  const isOpen = tournament.status === "registration";
  const hasSpace = tournament.teams_count < tournament.max_teams;
  const { registration, failed, retry } = my;

  if (loading) return <Card>{<p role="status">Проверяем вход…</p>}</Card>;
  if (error)
    return (
      <Card>
        <p className="error-message" role="alert">
          {error}
        </p>
        <button type="button" className="button button-secondary" onClick={refresh}>
          Повторить
        </button>
      </Card>
    );

  if (isOrganizer) {
    const pending = tournament.teams.filter((team) => team.status === "pending").length;
    const playing = tournament.status === "running";
    return (
      <Card title="Вы организатор">
        <strong className="participation-headline">
          {isOpen && pending
            ? `${pending} ${plural(pending, ["заявка ждёт", "заявки ждут", "заявок ждут"])} решения`
            : playing
              ? "Турнир идёт"
              : "Управление турниром"}
        </strong>
        <p className="soft">
          {isOpen
            ? "Подтвердите команды и закройте регистрацию, чтобы запустить сетку."
            : playing
              ? "Вносите счёт матчей в панели организатора — победители сами пройдут дальше."
              : "Заявки, запуск сетки и счёт матчей — в панели организатора."}
        </p>
        <Link className="button participation-cta" href={`/tournaments/${tournament.id}/manage`}>
          Панель организатора
        </Link>
      </Card>
    );
  }

  if (!user) {
    if (isOpen && hasSpace)
      return (
        <Card>
          <strong className="participation-headline">{seatsLeft(tournament)}</strong>
          <p className="soft">Войдите через Discord, чтобы подать заявку от команды.</p>
          <a className="button participation-cta" href={discordLoginUrl}>
            Войти и подать заявку
          </a>
        </Card>
      );
    return <Closed tournament={tournament} />;
  }

  if (failed)
    return (
      <Card>
        <p className="error-message" role="alert">
          Не удалось проверить заявку.
        </p>
        <button type="button" className="button button-secondary" onClick={retry}>
          Повторить
        </button>
      </Card>
    );
  if (registration === undefined) return <Card>{<p role="status">Проверяем заявку…</p>}</Card>;

  if (registration) {
    const team = tournament.teams.find((item) => item.id === registration.team_id) ?? {
      id: registration.team_id,
      name: "Ваша команда",
    };
    if (registration.status === "approved" && tournament.matches.length)
      return <InBracket tournament={tournament} team={team} />;
    const variants = {
      pending: {
        badge: <span className="badge badge-pending">На рассмотрении</span>,
        text: `${team.name} ждут решения организатора. Обычно до начала турнира.`,
        link: { href: `/teams/${team.id}`, label: "Состав команды →" },
      },
      approved: {
        badge: <span className="badge badge-approved">Команда участвует</span>,
        text: `${team.name} в списке. Сетка появится, когда организатор запустит турнир.`,
        link: { href: `/teams/${team.id}`, label: "Состав команды →" },
      },
      rejected: {
        badge: <span className="badge badge-rejected">Отклонена</span>,
        text: "Организатор не принял заявку. Вопросы можно задать ему в Discord.",
        link: { href: "/", label: "Другие турниры →" },
      },
    };
    const variant = variants[registration.status];
    return (
      <Card badge={variant.badge}>
        <TeamRow team={team} />
        <p className="soft">{variant.text}</p>
        <Link className="text-link" href={variant.link.href}>
          {variant.link.label}
        </Link>
      </Card>
    );
  }

  if (isOpen && hasSpace)
    return (
      <Card>
        <strong className="participation-headline">{seatsLeft(tournament)}</strong>
        <p className="soft">Соберите состав и подайте заявку — организатор её подтвердит.</p>
        <Link className="button participation-cta" href={`/tournaments/${tournament.id}/register`}>
          Зарегистрировать команду
        </Link>
      </Card>
    );
  return <Closed tournament={tournament} />;
}

function Closed({ tournament }) {
  const full = tournament.teams_count >= tournament.max_teams;
  const started = tournament.status === "running" || tournament.status === "finished";
  return (
    <Card>
      <strong className="participation-headline">
        {full ? `Все ${tournament.max_teams} мест заняты` : "Регистрация закрыта"}
      </strong>
      <p className="soft">
        {started
          ? "Заявки больше не принимаются. Следите за сеткой ниже."
          : "Заявки больше не принимаются. Следите за сеткой — она появится после старта."}
      </p>
      <Link className="text-link" href="/">
        Ближайшие турниры →
      </Link>
    </Card>
  );
}
