"use client";

import Link from "next/link";
import { use, useEffect, useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import MatchResultEditor from "@/components/MatchResultEditor";
import { Forbidden, LoadError, LoginRequired, NotFound } from "@/components/PageMessage";
import TeamAvatar from "@/components/TeamAvatar";
import { api } from "@/lib/api";
import { getChampion } from "@/lib/bracket";
import { plural, shortDate } from "@/lib/dates";
import { gameInfo } from "@/lib/games";
import "../../tournaments.css";
import "./manage.css";

const MIN_TEAMS_TO_CLOSE = 2;
const stageIndex = { draft: 0, registration: 0, closed: 1, running: 2, finished: 3 };

function teamsWord(count) {
  return plural(count, ["команда", "команды", "команд"]);
}

// Четыре этапа турнира: приём заявок → регистрация закрыта → идёт → завершён
function Stages({ tournament, approved }) {
  const current = stageIndex[tournament.status] ?? 0;
  const playable = tournament.matches.filter(
    (m) => !(m.status === "finished" && m.team2_id == null),
  );
  const played = playable.filter((m) => m.status === "finished").length;
  const stages = [
    {
      title: "Приём заявок",
      now: "Подтверждаете команды",
      done: `${approved} ${teamsWord(approved)} подтверждено`,
    },
    { title: "Регистрация закрыта", now: "Запускаете сетку", done: "Сетка построена" },
    {
      title: "Идёт",
      now: `Сыграно ${played} из ${playable.length} матчей`,
      next: "Вносите счёт матчей",
    },
    { title: "Завершён", now: "Чемпион определён", next: "После счёта финала" },
  ];
  return (
    <ol className="stages" aria-label="Этапы турнира">
      {stages.map((stage, index) => {
        const state =
          index < current || tournament.status === "finished"
            ? "done"
            : index === current
              ? "now"
              : "next";
        return (
          <li
            key={stage.title}
            className={`stage stage-${state}`}
            aria-current={state === "now" ? "step" : undefined}
          >
            <span className="stage-step">
              Этап {index + 1}
              {state === "now" ? " · сейчас" : state === "done" ? " · готово" : ""}
            </span>
            <strong>{stage.title}</strong>
            <span className="muted">
              {state === "done"
                ? (stage.done ?? stage.now)
                : state === "now"
                  ? stage.now
                  : (stage.next ?? stage.now)}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function Roster({ members }) {
  return (
    <ul className="roster-chips">
      {members.map((member, index) => (
        <li key={`${member.nickname}-${index}`}>
          {member.user_id != null ? (
            <Link href={`/users/${member.user_id}`}>{member.nickname}</Link>
          ) : (
            <span>{member.nickname}</span>
          )}
          {member.role === "captain" && " · капитан"}
          {member.role === "sub" && " · запасной"}
          {member.user_id == null && " · не на сайте"}
        </li>
      ))}
    </ul>
  );
}

function captainName(registration) {
  return registration.members.find((member) => member.role === "captain")?.nickname ?? "не указан";
}

export default function TournamentManagePage({ params }) {
  const { id } = use(params);
  const { user, loading: authLoading, error: authError, refresh } = useAuth();
  const [tournament, setTournament] = useState(null);
  const [registrations, setRegistrations] = useState([]);
  const [loadError, setLoadError] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const [busyId, setBusyId] = useState(null);
  const [cardErrors, setCardErrors] = useState({});
  const [confirm, setConfirm] = useState(null); // "close" | "start"
  const [working, setWorking] = useState(false);
  const [actionError, setActionError] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (authLoading || !user) return;
    const controller = new AbortController();
    setLoadError(null);
    setTournament(null);
    setRegistrations([]);
    Promise.all([
      api.getTournament(id, controller.signal),
      api.getRegistrations(id, controller.signal),
    ])
      .then(([tournamentData, registrationsData]) => {
        if (controller.signal.aborted) return;
        setTournament(tournamentData);
        setRegistrations(registrationsData.items ?? []);
      })
      .catch((err) => {
        if (!controller.signal.aborted) setLoadError({ status: err.status ?? 0 });
      });
    return () => controller.abort();
  }, [id, user, authLoading, attempt]);

  async function decide(registrationId, nextStatus) {
    setBusyId(registrationId);
    setCardErrors((prev) => ({ ...prev, [registrationId]: "" }));
    try {
      const updated = await api.decideRegistration(registrationId, nextStatus);
      setRegistrations((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
      setConfirm(null);
    } catch (err) {
      setCardErrors((prev) => ({
        ...prev,
        [registrationId]: err.message || "Не удалось обновить заявку",
      }));
    } finally {
      setBusyId(null);
    }
  }

  async function act(kind) {
    setWorking(true);
    setActionError("");
    try {
      if (kind === "close") {
        const updated = await api.closeRegistration(tournament.id);
        setTournament((prev) => ({ ...prev, ...updated }));
      } else {
        setTournament(await api.startTournament(tournament.id));
      }
      setConfirm(null);
    } catch (err) {
      setActionError(
        err.message ||
          (kind === "close" ? "Не удалось закрыть регистрацию" : "Не удалось запустить"),
      );
    } finally {
      setWorking(false);
    }
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/tournaments/${id}`);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  if (authLoading) return <p role="status">Проверяем вход…</p>;
  if (authError)
    return (
      <section className="tournament-page page-stack">
        <div className="notice notice-error" role="alert">
          <p>{authError}</p>
          <button type="button" className="button button-secondary button-small" onClick={refresh}>
            Повторить
          </button>
        </div>
      </section>
    );
  if (!user || loadError?.status === 401)
    return <LoginRequired title="Войдите, чтобы управлять турниром" />;
  if (loadError?.status === 403) return <Forbidden tournamentId={id} />;
  if (loadError?.status === 404) return <NotFound title="Турнир не найден" />;
  if (loadError)
    return (
      <LoadError
        title="Не удалось загрузить панель организатора"
        onRetry={() => setAttempt((value) => value + 1)}
      />
    );
  if (!tournament) return <p role="status">Загружаем панель…</p>;

  const byStatus = (status) => registrations.filter((item) => item.status === status);
  const pending = byStatus("pending");
  const approved = byStatus("approved");
  const rejected = byStatus("rejected");
  const isOpen = tournament.status === "registration";
  const isFull = approved.length >= tournament.max_teams;
  const free = Math.max(tournament.max_teams - approved.length, 0);
  const game = gameInfo(tournament.game);
  const champion = getChampion(tournament);
  const final = tournament.matches.find((match) => match.next_match_id == null);
  // сетка на ближайшую степень двойки, лишние места — проходы без игры (как services/bracket.py)
  const places = approved.length > 1 ? 2 ** Math.ceil(Math.log2(approved.length)) : 2;
  const byes = places - approved.length;

  return (
    <section className="tournament-page page-stack manage-page">
      <Link className="back-link" href={`/tournaments/${tournament.id}`}>
        ← К странице турнира
      </Link>

      <div className="manage-head">
        <div>
          <p className="eyebrow">Панель организатора</p>
          <h1 className="tournament-title">{tournament.title}</h1>
          <p className="soft">
            {shortDate(tournament.starts_at)} · {tournament.max_teams}{" "}
            {teamsWord(tournament.max_teams)}
            {game.short && ` · ${game.short}`}
          </p>
        </div>
        {(tournament.status === "running" || tournament.status === "finished") && (
          <Link className="button button-secondary" href={`/tournaments/${tournament.id}`}>
            Открыть сетку для зрителей
          </Link>
        )}
      </div>

      <Stages tournament={tournament} approved={approved.length} />

      {champion && (
        <section className="champion" aria-labelledby="champion-heading">
          <TeamAvatar name={champion.name} size="lg" accent />
          <div>
            <h2 id="champion-heading" className="eyebrow">
              Чемпион
            </h2>
            <p className="champion-name">{champion.name}</p>
            {final && (
              <p className="soft">
                Финал {final.score1} : {final.score2} против{" "}
                {tournament.teams.find(
                  (team) =>
                    team.id === (final.team1_id === champion.id ? final.team2_id : final.team1_id),
                )?.name ?? "соперника"}{" "}
                · все результаты сохранены
              </p>
            )}
          </div>
        </section>
      )}

      {(isOpen || tournament.status === "closed") && (
        <section className="panel manage-summary" aria-labelledby="summary-heading">
          <div className="manage-summary-main">
            <h2 id="summary-heading">
              Подтверждено {approved.length} из {tournament.max_teams}
            </h2>
            <ul className="summary-counts">
              <li>
                <strong>{approved.length}</strong> подтверждено
              </li>
              <li>
                <strong>{pending.length}</strong> {plural(pending.length, ["ждёт", "ждут", "ждут"])}{" "}
                решения
              </li>
              <li>
                <strong>{rejected.length}</strong>{" "}
                {plural(rejected.length, ["отклонена", "отклонены", "отклонено"])}
              </li>
              <li>
                <strong>{free}</strong>{" "}
                {plural(free, ["место свободно", "места свободны", "мест свободно"])}
              </li>
            </ul>
          </div>

          {isOpen && confirm !== "close" && (
            <div className="manage-action">
              {approved.length < MIN_TEAMS_TO_CLOSE ? (
                <>
                  <span className="badge badge-pending">Мало команд</span>
                  <p className="soft">
                    Закрыть регистрацию можно, когда подтверждены хотя бы {MIN_TEAMS_TO_CLOSE}{" "}
                    команды.
                  </p>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    className="button"
                    onClick={() => {
                      setActionError("");
                      setConfirm("close");
                    }}
                  >
                    Закрыть регистрацию
                  </button>
                  <p className="muted">После этого новые заявки не принимаются</p>
                </>
              )}
            </div>
          )}
          {isOpen && confirm === "close" && (
            <div className="confirm-box" role="region" aria-label="Подтверждение закрытия">
              <strong>Закрыть регистрацию?</strong>
              <p>
                В турнир попадут {approved.length} {teamsWord(approved.length)}.
                {pending.length > 0 &&
                  ` ${pending.length} ${plural(pending.length, ["заявка", "заявки", "заявок"])} без решения в сетку не попадут,`}{" "}
                новые команды подать заявку не смогут.
              </p>
              <div className="confirm-actions">
                <button
                  type="button"
                  className="button"
                  disabled={working}
                  onClick={() => act("close")}
                >
                  {working ? "Закрываем…" : "Закрыть"}
                </button>
                <button
                  type="button"
                  className="button button-secondary"
                  disabled={working}
                  onClick={() => setConfirm(null)}
                >
                  Отмена
                </button>
              </div>
            </div>
          )}

          {tournament.status === "closed" &&
            (confirm !== "start" ? (
              <div className="manage-action">
                <button
                  type="button"
                  className="button"
                  onClick={() => {
                    setActionError("");
                    setConfirm("start");
                  }}
                >
                  Запустить турнир
                </button>
                <p className="muted">Сетка построится из подтверждённых команд</p>
              </div>
            ) : (
              <div className="confirm-box" role="region" aria-label="Подтверждение запуска">
                <strong>Запустить турнир?</strong>
                <p>
                  Сетка на {places} мест, {approved.length} {teamsWord(approved.length)}.{" "}
                  {byes > 0 &&
                    `${byes} ${teamsWord(byes)} ${plural(byes, ["пройдёт", "пройдут", "пройдут"])} первый раунд без игры. `}
                  Отменить запуск нельзя.
                </p>
                <div className="confirm-actions">
                  <button
                    type="button"
                    className="button"
                    disabled={working}
                    onClick={() => act("start")}
                  >
                    {working ? "Запускаем…" : "Запустить"}
                  </button>
                  <button
                    type="button"
                    className="button button-secondary"
                    disabled={working}
                    onClick={() => setConfirm(null)}
                  >
                    Отмена
                  </button>
                </div>
              </div>
            ))}
          {actionError && (
            <p className="error-message" role="alert">
              {actionError}
            </p>
          )}
        </section>
      )}

      {(tournament.status === "running" || tournament.status === "finished") && (
        <section className="panel" aria-labelledby="matches-heading">
          <h2 id="matches-heading">Счёт матчей</h2>
          <MatchResultEditor
            matches={tournament.matches ?? []}
            teams={tournament.teams ?? []}
            onUpdated={setTournament}
          />
        </section>
      )}

      {(isOpen || tournament.status === "closed") && (
        <>
          <section className="panel" aria-labelledby="pending-heading">
            <div className="panel-heading">
              <h2 id="pending-heading">Ждут решения</h2>
              <span className="muted">{pending.length}</span>
            </div>
            {pending.length ? (
              <div className="application-list">
                {pending.map((registration) => (
                  <article className="application" key={registration.id}>
                    <div className="application-head">
                      <TeamAvatar name={registration.team.name} />
                      <div className="application-title">
                        <Link href={`/teams/${registration.team.id}`}>
                          {registration.team.name}
                        </Link>
                        <span className="muted">Капитан {captainName(registration)}</span>
                      </div>
                      {isOpen && (
                        <div className="application-actions">
                          <button
                            type="button"
                            className="button button-small"
                            disabled={isFull || busyId === registration.id}
                            title={isFull ? "Все места заняты" : undefined}
                            onClick={() => decide(registration.id, "approved")}
                          >
                            Подтвердить
                          </button>
                          <button
                            type="button"
                            className="button button-secondary button-small"
                            disabled={busyId === registration.id}
                            onClick={() => decide(registration.id, "rejected")}
                          >
                            Отклонить
                          </button>
                        </div>
                      )}
                    </div>
                    <Roster members={registration.members} />
                    {isOpen && isFull && <p className="muted">Все места заняты</p>}
                    {cardErrors[registration.id] && (
                      <p className="error-message" role="alert">
                        {cardErrors[registration.id]}
                      </p>
                    )}
                  </article>
                ))}
              </div>
            ) : (
              <div className="manage-empty">
                <p className="muted">
                  Новых заявок нет. Пригласите капитанов — пришлите им ссылку на турнир.
                </p>
                <button
                  type="button"
                  className="button button-secondary button-small"
                  onClick={copyLink}
                >
                  {copied ? "Ссылка скопирована" : "Копировать ссылку"}
                </button>
              </div>
            )}
          </section>

          <section className="panel" aria-labelledby="approved-heading">
            <div className="panel-heading">
              <h2 id="approved-heading">Подтверждены</h2>
              <span className="muted">{approved.length}</span>
            </div>
            {approved.length ? (
              <ul className="decided-list">
                {approved.map((registration) => (
                  <li key={registration.id}>
                    <Link href={`/teams/${registration.team.id}`}>{registration.team.name}</Link>
                    <span className="muted">Капитан {captainName(registration)}</span>
                    {isOpen && (
                      <button
                        type="button"
                        className="button button-secondary button-small"
                        disabled={busyId === registration.id}
                        onClick={() => decide(registration.id, "rejected")}
                      >
                        Отклонить
                      </button>
                    )}
                    {cardErrors[registration.id] && (
                      <p className="error-message" role="alert">
                        {cardErrors[registration.id]}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted">Подтверждённых команд пока нет.</p>
            )}
          </section>

          {rejected.length > 0 && (
            <section className="panel" aria-labelledby="rejected-heading">
              <h2 id="rejected-heading">Отклонены · {rejected.length}</h2>
              <ul className="decided-list">
                {rejected.map((registration) => (
                  <li key={registration.id}>
                    <span className="is-dim">{registration.team.name}</span>
                    <span className="muted">· капитан {captainName(registration)}</span>
                    {isOpen && (
                      <button
                        type="button"
                        className="button button-secondary button-small"
                        disabled={isFull || busyId === registration.id}
                        onClick={() => decide(registration.id, "approved")}
                      >
                        Вернуть и подтвердить
                      </button>
                    )}
                    {cardErrors[registration.id] && (
                      <p className="error-message" role="alert">
                        {cardErrors[registration.id]}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </section>
  );
}
