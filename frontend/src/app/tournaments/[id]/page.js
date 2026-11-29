"use client";

import Link from "next/link";
import { use, useEffect, useState } from "react";
import TeamAvatar from "@/components/TeamAvatar";
import TournamentLink from "@/components/TournamentLink";
import TournamentMatches from "@/components/TournamentMatches";
import TournamentRegistration, { useMyRegistration } from "@/components/TournamentRegistration";
import TournamentTeams from "@/components/TournamentTeams";
import { api } from "@/lib/api";
import { getChampion, tournamentStage } from "@/lib/bracket";
import { moscowDate } from "@/lib/dates";
import { gameInfo } from "@/lib/games";
import "../tournaments.css";

const statuses = {
  draft: "Черновик",
  registration: "Регистрация",
  closed: "Регистрация закрыта",
  running: "Идёт",
  finished: "Завершён",
};

function stageLabel(tournament) {
  if (tournament.status === "registration" || tournament.status === "draft") return "Регистрация";
  if (tournament.status === "closed") return "Ждёт старта";
  return tournamentStage(tournament)?.label ?? statuses[tournament.status];
}

export default function TournamentPage({ params }) {
  const { id } = use(params);
  const [tournament, setTournament] = useState(null);
  const [error, setError] = useState("");
  const [created, setCreated] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [loadedAt, setLoadedAt] = useState(null);
  const my = useMyRegistration(id);
  useEffect(() => {
    setCreated(new URLSearchParams(window.location.search).get("created") === "1");
    const controller = new AbortController();
    setError("");
    setTournament(null);
    let inFlight = false;
    let currentStatus;
    async function loadTournament() {
      if (inFlight) return;
      inFlight = true;
      try {
        const data = await api.getTournament(id, controller.signal);
        if (controller.signal.aborted) return;
        currentStatus = data.status;
        setTournament(data);
        setLoadedAt(new Date());
        setError("");
      } catch (err) {
        if (!controller.signal.aborted) {
          setError(err.status === 404 ? "Турнир не найден" : "Не удалось обновить турнир");
        }
      } finally {
        inFlight = false;
      }
    }
    function refreshVisibleTournament() {
      if (document.visibilityState === "visible") loadTournament();
    }
    loadTournament();
    const timer = setInterval(() => {
      if (currentStatus === "running") refreshVisibleTournament();
    }, 15000);
    window.addEventListener("focus", refreshVisibleTournament);
    document.addEventListener("visibilitychange", refreshVisibleTournament);
    return () => {
      controller.abort();
      clearInterval(timer);
      window.removeEventListener("focus", refreshVisibleTournament);
      document.removeEventListener("visibilitychange", refreshVisibleTournament);
    };
  }, [id, attempt]);

  if (error && !tournament)
    return (
      <section className="tournament-page page-stack">
        <Link className="back-link" href="/">
          ← Все турниры
        </Link>
        <div className="empty-state">
          <h1 className="empty-title">{error}</h1>
          <p>
            {error === "Турнир не найден"
              ? "Возможно, ссылка устарела или турнир удалён."
              : "Проверьте подключение к интернету и попробуйте ещё раз."}
          </p>
          <div className="empty-state-actions">
            {error !== "Турнир не найден" && (
              <button className="button" onClick={() => setAttempt((n) => n + 1)}>
                Повторить
              </button>
            )}
            <Link className="button button-secondary" href="/">
              Все турниры
            </Link>
          </div>
        </div>
      </section>
    );
  if (!tournament) return <p role="status">Загружаем турнир…</p>;
  const champion = getChampion(tournament);
  const game = gameInfo(tournament.game);
  const start = moscowDate(tournament.starts_at);
  const myTeamId = my.registration?.status === "approved" ? my.registration.team_id : null;

  return (
    <section className="tournament-page page-stack">
      <Link className="back-link" href="/">
        ← Все турниры
      </Link>
      {created && (
        <div className="notice notice-success" role="status">
          <p>
            <strong>Турнир создан</strong> Отправьте ссылку капитанам — заявки появятся в панели
            организатора.
          </p>
          <Link className="button button-secondary button-small" href={`/tournaments/${id}/manage`}>
            Панель организатора
          </Link>
        </div>
      )}
      {error && (
        <div className="notice notice-error" role="alert">
          <p>
            <strong>{error}</strong>{" "}
            {loadedAt &&
              `Показаны данные на ${moscowDate(loadedAt).time}. Счёт может быть устаревшим.`}
          </p>
          <button
            className="button button-secondary button-small"
            onClick={() => setAttempt((n) => n + 1)}
          >
            Повторить
          </button>
        </div>
      )}

      <div className="tournament-head">
        <div className="tournament-head-main">
          <div className="tournament-head-tags">
            <span className={`badge badge-${tournament.status}`}>
              {statuses[tournament.status]}
            </span>
            <span className="muted">{[game.name, game.format].filter(Boolean).join(" · ")}</span>
          </div>
          <h1 className="tournament-title">{tournament.title}</h1>
          <dl className="stat-strip">
            <div>
              <dt>Старт · МСК</dt>
              <dd>
                {start.day} {start.month}, {start.time}
              </dd>
            </div>
            <div>
              <dt>Команды</dt>
              <dd>
                {tournament.teams_count} из {tournament.max_teams}
              </dd>
            </div>
            <div>
              <dt>Формат</dt>
              <dd>На выбывание</dd>
            </div>
            <div>
              <dt>Стадия</dt>
              <dd>{stageLabel(tournament)}</dd>
            </div>
          </dl>
        </div>
        <TournamentRegistration key={tournament.id} tournament={tournament} my={my} />
      </div>

      {champion && (
        <section className="champion" aria-labelledby="champion-heading">
          <TeamAvatar name={champion.name} size="lg" accent />
          <div>
            <h2 id="champion-heading" className="eyebrow">
              Чемпион турнира
            </h2>
            <Link className="champion-name" href={`/teams/${champion.id}`}>
              {champion.name}
            </Link>
          </div>
        </section>
      )}

      <section className="panel" aria-labelledby="bracket-heading">
        <div className="panel-heading panel-heading-split">
          <h2 id="bracket-heading">Турнирная сетка</h2>
          {tournament.status === "running" && (
            <span className="live-note">Счёт обновляется сам, пока турнир идёт</span>
          )}
        </div>
        <TournamentMatches tournament={tournament} />
      </section>

      <div className="tournament-columns">
        <TournamentTeams tournament={tournament} myTeamId={myTeamId} />
        <div className="tournament-side">
          <section className="panel" aria-labelledby="about-heading">
            <h2 id="about-heading">О турнире</h2>
            <p className="preserve-lines soft">
              {tournament.description || "Организатор не добавил описание."}
            </p>
          </section>
          <section className="panel" aria-labelledby="rules-heading">
            <h2 id="rules-heading">Правила</h2>
            <p className="preserve-lines soft">
              {tournament.rules ||
                "Организатор пока не добавил правила. Уточните формат в Discord."}
            </p>
          </section>
          <section className="panel" aria-labelledby="share-heading">
            <h2 id="share-heading">Позвать зрителей</h2>
            <TournamentLink id={tournament.id} />
          </section>
        </div>
      </div>
    </section>
  );
}
