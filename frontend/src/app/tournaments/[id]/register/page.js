"use client";

import Link from "next/link";
import { use, useEffect, useRef, useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import FormAside from "@/components/FormAside";
import { LoadError, LoginRequired, NotFound } from "@/components/PageMessage";
import TeamAvatar from "@/components/TeamAvatar";
import { api } from "@/lib/api";
import { shortDate } from "@/lib/dates";
import { gameInfo } from "@/lib/games";
import "../../tournaments.css";
import "./registration.css";

export default function TournamentRegisterPage({ params }) {
  const { id } = use(params);
  const { user, loading, error: authError, refresh } = useAuth();
  const [tournament, setTournament] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [teams, setTeams] = useState(null);
  const [teamsError, setTeamsError] = useState(false);
  const [choice, setChoice] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [submitted, setSubmitted] = useState(null);
  const inFlight = useRef(false);
  const team = teams?.find((item) => item.id === choice);
  const back = `/tournaments/${encodeURIComponent(id)}`;

  useEffect(() => {
    const controller = new AbortController();
    setTournament(null);
    setLoadError(null);
    setSubmitted(null);
    api.getTournament(id, controller.signal).then(
      (data) => !controller.signal.aborted && setTournament(data),
      (failure) => !controller.signal.aborted && setLoadError(failure),
    );
    return () => controller.abort();
  }, [id, attempt]);

  useEffect(() => {
    setTeams(null);
    setTeamsError(false);
    if (!user) return;
    const controller = new AbortController();
    api.getMyTeams(controller.signal).then(
      (data) => {
        if (controller.signal.aborted) return;
        const owned = data.items.filter((item) => item.captain_id === user.id);
        setTeams(owned);
        setChoice((previous) =>
          owned.some((item) => item.id === previous && item.roster_ready)
            ? previous
            : (owned.find((item) => item.roster_ready)?.id ?? null),
        );
      },
      () => !controller.signal.aborted && setTeamsError(true),
    );
    return () => controller.abort();
  }, [user, attempt]);

  async function submit(event) {
    event.preventDefault();
    if (inFlight.current || !team?.roster_ready) return;
    inFlight.current = true;
    setPending(true);
    setError("");
    try {
      await api.registerTeam(id, team.id);
      setSubmitted(team);
    } catch (failure) {
      setError(failure.message || "Не удалось отправить заявку. Повторите ещё раз.");
      if (failure.status === 401) refresh();
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }

  if (loadError)
    return loadError.status === 404 ? (
      <NotFound title="Турнир не найден" />
    ) : (
      <LoadError title="Не удалось загрузить турнир" onRetry={() => setAttempt((n) => n + 1)} />
    );
  if (!tournament) return <p role="status">Загружаем турнир…</p>;
  if (loading) return <p role="status">Проверяем вход…</p>;
  if (authError) return <LoadError title="Не удалось проверить вход" onRetry={refresh} />;
  if (!user) return <LoginRequired title="Войдите, чтобы подать заявку" />;
  if (teamsError)
    return (
      <LoadError
        title="Не удалось загрузить ваши команды"
        onRetry={() => setAttempt((n) => n + 1)}
      />
    );
  if (teams === null) return <p role="status">Загружаем ваши команды…</p>;
  if (submitted)
    return (
      <section className="page-message">
        <div className="empty-state">
          <h1>Заявка отправлена</h1>
          <p>{submitted.name} ждёт решения организатора.</p>
          <div className="empty-state-actions">
            <Link className="button" href={back}>
              Вернуться к турниру
            </Link>
            <Link className="button button-secondary" href={`/teams/${submitted.id}`}>
              Профиль команды
            </Link>
          </div>
        </div>
      </section>
    );
  const open =
    tournament.status === "registration" && tournament.teams_count < tournament.max_teams;
  const game = gameInfo(tournament.game);
  return (
    <section className="tournament-page page-stack team-registration">
      <Link className="back-link" href={back}>
        ← {tournament.title}
      </Link>
      <div className="form-intro">
        <h1>Заявка команды</h1>
        <p className="soft">
          Выберите команду, которую вы заранее собрали в «Моей команде». Заявку подаёт капитан.
        </p>
      </div>
      <div className="form-layout">
        <form className="panel tournament-form" onSubmit={submit} aria-busy={pending}>
          {!open && (
            <p className="notice">
              {tournament.status === "registration" ? "Все места заняты" : "Регистрация закрыта"}
            </p>
          )}
          {!teams.length ? (
            <div className="empty-state">
              <h2>Сначала соберите команду</h2>
              <p>Создайте команду в «Моей команде» и дождитесь подтверждения игроков.</p>
              <Link className="button" href="/my-team">
                Создать команду
              </Link>
            </div>
          ) : (
            <>
              <fieldset className="choice-field" disabled={pending || !open}>
                <legend>От какой команды заявка</legend>
                <div className="team-choices">
                  {teams.map((item) => (
                    <label
                      key={item.id}
                      className={`team-choice${choice === item.id ? " is-checked" : ""}`}
                    >
                      <input
                        type="radio"
                        name="team-choice"
                        checked={choice === item.id}
                        disabled={!item.roster_ready}
                        onChange={() => {
                          setChoice(item.id);
                          setError("");
                        }}
                      />
                      <TeamAvatar name={item.name} />
                      <span className="team-choice-text">
                        <strong>{item.name}</strong>
                        <span className="muted">
                          {item.roster_ready
                            ? item.members.map((member) => member.nickname).join(", ")
                            : `Состав не готов${item.pending_invitations ? ` · ожидают ответа: ${item.pending_invitations}` : " · нужно 5 основных"}`}
                        </span>
                      </span>
                    </label>
                  ))}
                </div>
              </fieldset>
              <p>
                <Link className="text-link" href="/my-team">
                  Собрать или изменить команду →
                </Link>
              </p>
              {error && (
                <p className="error-message" role="alert">
                  {error}
                </p>
              )}
              <div className="form-actions">
                <span className="muted">
                  {team ? `Заявка от ${team.name}` : "Выберите готовую команду"}
                </span>
                <button
                  className="button button-large"
                  type="submit"
                  disabled={pending || !open || !team?.roster_ready}
                >
                  {pending ? "Отправляем…" : "Подать заявку"}
                </button>
              </div>
            </>
          )}
        </form>
        <FormAside
          heading="Турнир"
          title={tournament.title}
          meta={[shortDate(tournament.starts_at), game.short, game.format]
            .filter(Boolean)
            .join(" · ")}
          tournament={tournament}
          badge={
            <span className="badge badge-registration">
              {open ? "Регистрация" : "Регистрация закрыта"}
            </span>
          }
          steps={[
            "Команда собирается до подачи заявки.",
            "Игроки сначала принимают приглашения.",
            "Организатор проверяет готовый состав.",
          ]}
        />
      </div>
    </section>
  );
}
