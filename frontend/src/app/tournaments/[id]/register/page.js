"use client";

import Link from "next/link";
import { use, useEffect, useRef, useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import FormAside from "@/components/FormAside";
import { LoadError, LoginRequired, NotFound } from "@/components/PageMessage";
import RosterField, { PlayerAvatar } from "@/components/RosterField";
import TeamAvatar from "@/components/TeamAvatar";
import { api } from "@/lib/api";
import { shortDate } from "@/lib/dates";
import { gameInfo } from "@/lib/games";
import "../../tournaments.css";
import "./registration.css";

const slots = Array.from({ length: 6 }, (_, index) => ({
  id: `member-${index + 1}`,
  role: index < 4 ? "main" : "sub",
  label: index < 4 ? `Основной игрок ${index + 1}` : `Запасной ${index - 3}`,
}));

function validate(name, members, captain) {
  const errors = {};
  const names = new Set([captain.nickname.trim().toLowerCase()]);
  const players = new Set([captain.id]);
  if (Array.from(name).length < 2 || Array.from(name).length > 32) {
    errors.name = "Введите название от 2 до 32 символов";
  }
  slots.forEach(({ id, role }, index) => {
    const { nickname, player } = members[index];
    const trimmed = nickname.trim();
    if (!trimmed && role === "sub") return;
    const key = trimmed.toLowerCase();
    if (Array.from(trimmed).length < 2 || Array.from(trimmed).length > 32) {
      errors[id] = "Введите ник от 2 до 32 символов";
    } else if (key === captain.nickname.trim().toLowerCase() || player?.id === captain.id) {
      errors[id] = "Капитан уже включён в состав";
    } else if (names.has(key) || (player && players.has(player.id))) {
      errors[id] = "Игрок уже указан в составе";
    }
    names.add(key);
    if (player) players.add(player.id);
  });
  return errors;
}

export default function TournamentRegisterPage({ params }) {
  const { id } = use(params);
  const { user, loading, error: authError, refresh } = useAuth();
  const [name, setName] = useState("");
  const [members, setMembers] = useState(() => slots.map(() => ({ nickname: "", player: null })));
  const [errors, setErrors] = useState({});
  // ошибка отправки: { title, text, link } — показывается плашкой над кнопкой
  const [error, setError] = useState(null);
  const [tournament, setTournament] = useState(null);
  const [tournamentError, setTournamentError] = useState(null);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [pending, setPending] = useState(false);
  const [submitted, setSubmitted] = useState(null); // название команды, от которой ушла заявка
  // свои команды (где я капитан): null — ещё грузим; choice — id выбранной или "new"
  const [myTeams, setMyTeams] = useState(null);
  const [choice, setChoice] = useState("new");
  const inFlight = useRef(false);
  const createdTeam = useRef(null);
  const tournamentId = id;
  const back = `/tournaments/${encodeURIComponent(tournamentId)}`;

  // турнир — для карточки справа и проверки перед созданием команды
  useEffect(() => {
    const controller = new AbortController();
    setTournament(null);
    setTournamentError(null);
    api.getTournament(tournamentId, controller.signal).then(
      (data) => !controller.signal.aborted && setTournament(data),
      (failure) => !controller.signal.aborted && setTournamentError(failure),
    );
    return () => controller.abort();
  }, [tournamentId, loadAttempt]);

  useEffect(() => {
    if (!user) return;
    const controller = new AbortController();
    api.getMyTeams(controller.signal).then(
      (data) => {
        if (controller.signal.aborted) return;
        setMyTeams(data.items);
        // по умолчанию — заявка от уже собранной команды, если она есть
        if (data.items.length) setChoice(data.items[0].id);
      },
      () => !controller.signal.aborted && setMyTeams([]),
    );
    return () => controller.abort();
  }, [user]);

  const existing = choice === "new" ? null : myTeams?.find((team) => team.id === choice);

  // Отказ при отправке: регистрацию закрыли или места заняли, пока заполняли форму
  function refusal(message) {
    if (message === "Регистрация закрыта")
      return {
        title: "Регистрация уже закрыта",
        text: "Организатор закрыл приём заявок, пока вы заполняли форму. Заявку уже не примут.",
        link: true,
      };
    if (message === "Мест нет")
      return {
        title: "Мест нет",
        text: "Пока вы заполняли форму, все места заняли.",
        link: true,
      };
    return { title: "Заявка не отправлена", text: message };
  }

  async function submit(event) {
    event.preventDefault();
    if (inFlight.current || !user) return;
    setError(null);
    if (existing) {
      await applyWithExisting(existing);
      return;
    }
    const cleanName = name.trim();
    const nextErrors = validate(cleanName, members, user);
    setErrors(nextErrors);
    const first = Object.keys(nextErrors)[0];
    if (first) {
      document.getElementById(first)?.focus();
      return;
    }

    const data = {
      name: cleanName,
      members: members.flatMap(({ nickname, player }, index) =>
        nickname.trim()
          ? [{ nickname: nickname.trim(), user_id: player?.id ?? null, role: slots[index].role }]
          : [],
      ),
    };
    const key = JSON.stringify([user.id, tournamentId, data]);
    inFlight.current = true;
    setPending(true);
    try {
      // При ошибке второго запроса повторяем заявку с уже созданной командой.
      if (createdTeam.current?.key !== key) {
        // Команда создаётся до заявки, поэтому сначала проверяем, что заявку ещё примут:
        // иначе после отказа в базе осталась бы лишняя команда.
        const current = await api.getTournament(tournamentId);
        if (current.status !== "registration") {
          setError(refusal("Регистрация закрыта"));
          return;
        }
        if (current.teams_count >= current.max_teams) {
          setError(refusal("Мест нет"));
          return;
        }
        const team = await api.createTeam(data);
        createdTeam.current = { key, id: team.id };
      }
      await api.registerTeam(tournamentId, createdTeam.current.id);
      setSubmitted(cleanName);
    } catch (failure) {
      setError(
        failure.status
          ? refusal(failure.message)
          : { title: "Нет связи", text: "Не удалось отправить заявку. Попробуйте снова." },
      );
      if (failure.status === 401) refresh();
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }

  // Заявка от уже собранной команды: состав не вводится заново
  async function applyWithExisting(team) {
    inFlight.current = true;
    setPending(true);
    try {
      const current = await api.getTournament(tournamentId);
      if (current.status !== "registration") {
        setError(refusal("Регистрация закрыта"));
        return;
      }
      if (current.teams_count >= current.max_teams) {
        setError(refusal("Мест нет"));
        return;
      }
      await api.registerTeam(tournamentId, team.id);
      createdTeam.current = { key: null, id: team.id };
      setSubmitted(team.name);
    } catch (failure) {
      setError(
        failure.status
          ? refusal(failure.message)
          : { title: "Нет связи", text: "Не удалось отправить заявку. Попробуйте снова." },
      );
      if (failure.status === 401) refresh();
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }

  function renderMember(slot, index) {
    return (
      <RosterField
        key={slot.id}
        id={slot.id}
        label={slot.label}
        member={members[index]}
        captainId={user.id}
        required={slot.role === "main"}
        error={errors[slot.id]}
        onChange={(member) => {
          setMembers((current) => current.map((item, i) => (i === index ? member : item)));
          setErrors({});
        }}
      />
    );
  }

  const game = gameInfo(tournament?.game);
  const aside = tournament && (
    <FormAside
      heading="Турнир"
      badge={
        <span className={`badge badge-${tournament.status}`}>
          {tournament.status === "registration" ? "Регистрация" : "Регистрация закрыта"}
        </span>
      }
      title={tournament.title}
      meta={[shortDate(tournament.starts_at), game.short, game.format].filter(Boolean).join(" · ")}
      tournament={tournament}
      steps={[
        "Организатор рассмотрит её до начала турнира.",
        "Статус заявки будет на странице турнира и команды.",
        "После старта команда появится в сетке.",
      ]}
    />
  );

  if (tournamentError)
    return tournamentError.status === 404 ? (
      <NotFound title="Турнир не найден" />
    ) : (
      <LoadError
        title="Не удалось загрузить турнир"
        onRetry={() => setLoadAttempt((value) => value + 1)}
      />
    );
  if (!tournament) return <p role="status">Загружаем турнир…</p>;
  if (loading) return <p role="status">Проверяем вход…</p>;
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
  if (!user) return <LoginRequired title="Войдите, чтобы подать заявку" />;

  if (submitted)
    return (
      <section className="tournament-page page-stack">
        <div className="empty-state">
          <h1 className="empty-title">Заявка отправлена</h1>
          <p>
            {submitted} ждут решения организатора{tournament ? ` ${tournament.title}` : ""}. Статус
            будет на странице турнира и в профиле команды.
          </p>
          <div className="empty-state-actions">
            <Link className="button" href={back}>
              Вернуться к турниру
            </Link>
            {createdTeam.current && (
              <Link className="button button-secondary" href={`/teams/${createdTeam.current.id}`}>
                Профиль команды
              </Link>
            )}
          </div>
        </div>
      </section>
    );

  return (
    <section className="tournament-page page-stack team-registration">
      <Link className="back-link" href={back}>
        ← {tournament?.title ?? "К турниру"}
      </Link>
      <div className="form-intro">
        <h1>Заявка команды</h1>
      </div>
      <div className="form-layout">
        <form className="panel tournament-form" onSubmit={submit} noValidate aria-busy={pending}>
          <fieldset disabled={pending}>
            <legend className="sr-only">Данные команды</legend>
            {myTeams?.length > 0 && (
              <fieldset className="choice-field">
                <legend>От какой команды заявка</legend>
                <div className="team-choices">
                  {myTeams.map((team) => (
                    <label
                      key={team.id}
                      className={`team-choice${choice === team.id ? " is-checked" : ""}`}
                    >
                      <input
                        type="radio"
                        name="team-choice"
                        checked={choice === team.id}
                        onChange={() => {
                          setChoice(team.id);
                          setError(null);
                        }}
                      />
                      <TeamAvatar name={team.name} accent={choice === team.id} />
                      <span className="team-choice-text">
                        <strong>{team.name}</strong>
                        <span className="muted">
                          {team.members.map((member) => member.nickname).join(", ")}
                        </span>
                      </span>
                    </label>
                  ))}
                  <label className={`team-choice${choice === "new" ? " is-checked" : ""}`}>
                    <input
                      type="radio"
                      name="team-choice"
                      checked={choice === "new"}
                      onChange={() => {
                        setChoice("new");
                        setError(null);
                      }}
                    />
                    <span className="avatar avatar-md avatar-dashed" aria-hidden="true">
                      +
                    </span>
                    <span className="team-choice-text">
                      <strong>Новая команда</strong>
                      <span className="muted">Собрать другой состав</span>
                    </span>
                  </label>
                </div>
              </fieldset>
            )}
            {!existing && (
              <>
                <div className="field">
                  <label htmlFor="name">Название команды</label>
                  <input
                    id="name"
                    value={name}
                    onChange={(event) => {
                      setName(event.target.value);
                      setErrors((current) => ({ ...current, name: undefined }));
                    }}
                    required
                    placeholder="Night Wolves"
                    aria-invalid={Boolean(errors.name)}
                    aria-describedby={errors.name ? "name-error" : "name-hint"}
                  />
                  {errors.name ? (
                    <p className="field-error" id="name-error">
                      {errors.name}
                    </p>
                  ) : (
                    <p className="field-hint" id="name-hint">
                      Название — от 2 до 32 символов
                    </p>
                  )}
                </div>
                <div className="roster-group">
                  <h2 className="roster-group-title">Основной состав</h2>
                  <p className="muted">Введите 2 первые буквы ника — подскажем игроков с сайта</p>
                  <div className="field">
                    <span className="field-label">Капитан</span>
                    <div className="roster-input is-static">
                      <PlayerAvatar player={user} />
                      <strong>{user.nickname}</strong>
                      <span className="roster-status is-online">это вы</span>
                    </div>
                  </div>
                  <div className="form-row">{slots.slice(0, 4).map(renderMember)}</div>
                </div>
                <div className="roster-group">
                  <h2 className="roster-group-title">
                    Запасные <span className="muted">· необязательно</span>
                  </h2>
                  <div className="form-row">
                    {slots.slice(4).map((slot, index) => renderMember(slot, index + 4))}
                  </div>
                </div>
              </>
            )}
          </fieldset>
          {error && (
            <div className="notice notice-error" role="alert">
              <p>
                <strong>{error.title}</strong> {error.text}
              </p>
              {error.link && (
                <Link className="button button-secondary button-small" href="/">
                  Ближайшие турниры
                </Link>
              )}
            </div>
          )}
          <div className="form-actions">
            <span className="muted">
              {existing
                ? `Заявка от ${existing.name} с текущим составом`
                : "5 основных и до 2 запасных"}
            </span>
            <button className="button button-large" type="submit" disabled={pending}>
              {pending ? "Отправляем…" : "Подать заявку"}
            </button>
          </div>
        </form>
        {aside}
      </div>
    </section>
  );
}
