"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import { LoginRequired, LoadError } from "@/components/PageMessage";
import RosterField, { PlayerAvatar } from "@/components/RosterField";
import TeamAvatar from "@/components/TeamAvatar";
import { api } from "@/lib/api";
import { plural } from "@/lib/dates";
import "../tournaments/tournaments.css";
import "./teams.css";

const roles = { captain: "Капитан", main: "Основной игрок", sub: "Запасной" };
const statuses = {
  pending: "Ожидает ответа",
  accepted: "Принято",
  rejected: "Отклонено",
  cancelled: "Отменено",
};
const emptyPlayer = { nickname: "", player: null };

export default function MyTeamPage() {
  const { user, loading, error: authError, refresh } = useAuth();
  const [teams, setTeams] = useState(null);
  const [incoming, setIncoming] = useState([]);
  const [outgoing, setOutgoing] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [name, setName] = useState("");
  const [nameError, setNameError] = useState("");
  const [player, setPlayer] = useState(emptyPlayer);
  const [role, setRole] = useState("main");
  const [roleChange, setRoleChange] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const [outgoingAttempt, setOutgoingAttempt] = useState(0);
  const [loadError, setLoadError] = useState(false);
  const [inviteError, setInviteError] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false);
  const team = teams?.find((item) => item.id === selectedId);
  const captain = team?.captain_id === user?.id;
  const changingMember = team?.members.find((member) => member.user_id === roleChange?.userId);
  const rolePartners =
    team?.members.filter((member) => member.user_id !== null && member.role === roleChange?.role) ??
    [];
  // Капитану показываем только приглашения без ответа: принявшие уже в составе,
  // а отклонённые и отменённые места не занимают. Полная история остаётся в API.
  const waiting = outgoing.filter((item) => item.status === "pending");
  const targetFull =
    roleChange &&
    team &&
    team.members.filter((member) => member.role === roleChange.role).length +
      waiting.filter((item) => item.role === roleChange.role).length >=
      (roleChange.role === "main" ? 4 : 2);

  useEffect(() => {
    setTeams(null);
    setIncoming([]);
    setSelectedId(null);
  }, [user]);

  useEffect(() => {
    if (!user) return;
    const controller = new AbortController();
    let active = false;
    async function load() {
      if (active || document.visibilityState !== "visible") return;
      active = true;
      try {
        const [owned, invites] = await Promise.all([
          api.getMyTeams(controller.signal),
          api.getMyInvitations(controller.signal),
        ]);
        if (controller.signal.aborted) return;
        setTeams(owned.items);
        setIncoming(invites.items);
        setLoadError(false);
        setSelectedId((id) =>
          owned.items.some((item) => item.id === id) ? id : (owned.items[0]?.id ?? null),
        );
      } catch {
        if (!controller.signal.aborted) setLoadError(true);
      } finally {
        active = false;
      }
    }
    load();
    const timer = setInterval(load, 15000);
    window.addEventListener("focus", load);
    document.addEventListener("visibilitychange", load);
    return () => {
      controller.abort();
      clearInterval(timer);
      window.removeEventListener("focus", load);
      document.removeEventListener("visibilitychange", load);
    };
  }, [user, attempt]);

  useEffect(() => {
    setOutgoing([]);
    setInviteError(false);
    if (!captain || !selectedId) return;
    const controller = new AbortController();
    api.getTeamInvitations(selectedId, controller.signal).then(
      (data) => !controller.signal.aborted && setOutgoing(data.items),
      () => !controller.signal.aborted && setInviteError(true),
    );
    return () => controller.abort();
  }, [captain, selectedId, outgoingAttempt, teams]);

  useEffect(() => {
    setPlayer(emptyPlayer);
    setRoleChange(null);
  }, [selectedId]);

  // onError(failure) может показать ошибку у своего поля и вернуть true — тогда общей ошибки нет
  async function act(action, success, onError) {
    if (submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await action();
      setNotice(success);
      setAttempt((n) => n + 1);
      setOutgoingAttempt((n) => n + 1);
    } catch (failure) {
      if (onError?.(failure)) return;
      setError(failure.message || "Не удалось выполнить действие. Повторите ещё раз.");
      if (failure.status === 401) refresh();
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  function create(event) {
    event.preventDefault();
    const title = name.trim();
    if (Array.from(title).length < 2 || Array.from(title).length > 32) {
      setNameError("Название команды — от 2 до 32 символов");
      return;
    }
    setNameError("");
    act(
      async () => {
        const created = await api.createTeam({ name: title });
        setSelectedId(created.id);
        setName("");
      },
      "Команда создана. Пригласите игроков в состав.",
      (failure) => {
        // 409 — название занято (регистр не важен): подсказываем прямо под полем
        if (failure.status !== 409) return false;
        setNameError(failure.message);
        return true;
      },
    );
  }

  function invite(event) {
    event.preventDefault();
    if (!player.player) {
      setError("Выберите игрока с аккаунтом из подсказок поиска");
      return;
    }
    act(async () => {
      await api.invitePlayer(team.id, { user_id: player.player.id, role });
      setPlayer(emptyPlayer);
    }, "Приглашение отправлено. Игрок увидит его в «Моей команде».");
  }

  function changeRole(event) {
    event.preventDefault();
    if (!roleChange || (targetFull && !roleChange.partnerId)) return;
    act(async () => {
      await api.changeTeamMemberRole(team.id, roleChange.userId, {
        role: roleChange.role,
        ...(roleChange.partnerId ? { swap_user_id: Number(roleChange.partnerId) } : {}),
      });
      setRoleChange(null);
    }, "Роли игроков обновлены");
  }

  if (loading) return <p role="status">Проверяем вход…</p>;
  if (authError) return <LoadError title="Не удалось проверить вход" onRetry={refresh} />;
  if (!user) return <LoginRequired title="Войдите, чтобы собрать команду" />;
  if (loadError && teams === null)
    return (
      <LoadError title="Не удалось загрузить команды" onRetry={() => setAttempt((n) => n + 1)} />
    );
  if (teams === null) return <p role="status">Загружаем команды и приглашения…</p>;

  return (
    <section className="tournament-page page-stack my-teams">
      <div className="form-intro">
        <h1>Моя команда</h1>
        <p className="soft">
          Соберите состав заранее, затем выберите команду при подаче заявки на турнир. Команд может
          быть несколько.
        </p>
      </div>
      {error && (
        <div className="notice notice-error" role="alert">
          {error}
        </div>
      )}
      {notice && (
        <div className="notice notice-success" role="status">
          {notice}
        </div>
      )}
      {loadError && (
        <div className="notice notice-error" role="alert">
          Не удалось обновить команды.{" "}
          <button className="text-link" onClick={() => setAttempt((n) => n + 1)}>
            Повторить
          </button>
        </div>
      )}
      <section className="panel invitation-banner" aria-labelledby="invitations-heading">
        <h2 id="invitations-heading">Приглашения в команду · {incoming.length}</h2>
        {!incoming.length && (
          <p className="muted">
            Новых приглашений пока нет. Если капитан пригласит вас, здесь появятся кнопки ответа.
          </p>
        )}
        <ul className="team-rows">
          {incoming.map((item) => (
            <li key={item.id} className="team-row">
              <TeamAvatar name={item.team_name} />
              <div className="team-row-text">
                <Link href={`/teams/${item.team_id}`}>
                  <strong>{item.team_name}</strong>
                </Link>
                <span className="muted">
                  Пригласил {item.captain.nickname} · {roles[item.role]}
                </span>
              </div>
              <div className="team-row-actions">
                <button
                  className="button button-small"
                  disabled={busy}
                  onClick={() =>
                    act(
                      () => api.answerInvitation(item.id, "accepted"),
                      `Вы вступили в ${item.team_name}`,
                    )
                  }
                >
                  Принять
                </button>
                <button
                  className="button button-secondary button-small"
                  disabled={busy}
                  onClick={() =>
                    act(() => api.answerInvitation(item.id, "rejected"), "Приглашение отклонено")
                  }
                >
                  Отклонить
                </button>
              </div>
            </li>
          ))}
        </ul>
      </section>
      <div className="team-workspace">
        <section className="panel" aria-labelledby="my-teams-heading">
          <h2 id="my-teams-heading">Мои команды · {teams.length}</h2>
          {!teams.length && (
            <p className="muted">Создайте первую команду или примите приглашение.</p>
          )}
          <div className="team-picker">
            {teams.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`team-pick${item.id === selectedId ? " is-selected" : ""}`}
                aria-pressed={item.id === selectedId}
                onClick={() => {
                  setSelectedId(item.id);
                  setError("");
                  setNotice("");
                }}
              >
                <TeamAvatar name={item.name} />
                <span>
                  <strong>{item.name}</strong>
                  <span className="muted">
                    {item.captain_id === user.id ? "Вы капитан" : "Вы участник"} ·{" "}
                    {item.members.length}{" "}
                    {plural(item.members.length, ["игрок", "игрока", "игроков"])}
                  </span>
                </span>
              </button>
            ))}
          </div>
          <form onSubmit={create} className="create-team-form">
            <label htmlFor="team-name">
              {teams.length ? "Создать ещё одну команду" : "Создать команду"}
            </label>
            <input
              id="team-name"
              value={name}
              onChange={(event) => {
                setName(event.target.value);
                setNameError("");
              }}
              placeholder="Название команды"
              maxLength={32}
              required
              disabled={busy}
              aria-invalid={Boolean(nameError)}
              aria-describedby={nameError ? "team-name-error" : undefined}
            />
            {nameError && (
              <p className="field-error" id="team-name-error">
                {nameError}
              </p>
            )}
            <button className="button" disabled={busy}>
              Создать команду
            </button>
          </form>
        </section>
        {team && (
          <section className="panel team-details" aria-labelledby="team-heading">
            <div className="team-details-head">
              <h2 id="team-heading">{team.name}</h2>
              <Link className="text-link" href={`/teams/${team.id}`}>
                Профиль команды →
              </Link>
            </div>
            <p className="soft">
              {team.roster_ready
                ? "Состав готов к подаче заявки"
                : "Нужно 5 основных: капитан и 4 игрока. До 2 запасных — необязательно."}
            </p>
            {team.roster_locked && (
              <p className="notice">
                Состав закреплён за действующей заявкой на турнир. Изменения будут доступны после
                отклонения заявки или завершения турнира.
              </p>
            )}
            <ul className="team-rows">
              {team.members.map((member, index) => (
                <li className="team-row" key={`${member.user_id ?? "offline"}-${index}`}>
                  <PlayerAvatar player={member} size="md" />
                  <div className="team-row-text">
                    <strong>{member.nickname}</strong>
                    <span className="muted">
                      {roles[member.role]}
                      {member.user_id === null ? " · старый состав, без аккаунта" : ""}
                    </span>
                  </div>
                  {captain && member.user_id !== null && member.role !== "captain" && (
                    <button
                      type="button"
                      className="button button-secondary button-small"
                      disabled={busy || team.roster_locked}
                      aria-label={`Изменить роль: ${member.nickname}`}
                      onClick={() => {
                        setError("");
                        setRoleChange({
                          userId: member.user_id,
                          role: member.role === "main" ? "sub" : "main",
                          partnerId: "",
                        });
                      }}
                    >
                      {member.role === "main" ? "В запасные" : "В основные"}
                    </button>
                  )}
                  {member.user_id !== null &&
                    member.role !== "captain" &&
                    (captain || member.user_id === user.id) && (
                      <button
                        className="button button-secondary button-small"
                        disabled={busy || team.roster_locked}
                        onClick={() =>
                          act(
                            () => api.removeTeamMember(team.id, member.user_id),
                            "Состав обновлён",
                          )
                        }
                      >
                        {captain ? "Убрать" : "Выйти"}
                      </button>
                    )}
                </li>
              ))}
            </ul>
            {captain && changingMember && (
              <form className="role-change-form" onSubmit={changeRole}>
                <fieldset disabled={busy || team.roster_locked}>
                  <legend>Изменить роль: {changingMember.nickname}</legend>
                  <p className="soft">
                    Новая роль — {roles[roleChange.role].toLowerCase()}. Если место занято, выберите
                    игрока для обмена.
                  </p>
                  <div className="field">
                    <label htmlFor="role-swap">Как изменить роль</label>
                    <select
                      id="role-swap"
                      value={roleChange.partnerId}
                      onChange={(event) =>
                        setRoleChange((current) => ({ ...current, partnerId: event.target.value }))
                      }
                    >
                      <option value="" disabled={targetFull}>
                        {targetFull ? "Выберите игрока для обмена" : "Без обмена — свободное место"}
                      </option>
                      {rolePartners.map((member) => (
                        <option key={member.user_id} value={member.user_id}>
                          Поменять местами с {member.nickname}
                        </option>
                      ))}
                    </select>
                  </div>
                  {targetFull && !rolePartners.length && (
                    <p className="muted">
                      Места заняты приглашениями. Сначала отмените лишнее приглашение или дождитесь
                      ответа.
                    </p>
                  )}
                  <div className="team-row-actions">
                    <button
                      className="button button-small"
                      disabled={targetFull && !roleChange.partnerId}
                    >
                      Сохранить роль
                    </button>
                    <button
                      type="button"
                      className="button button-secondary button-small"
                      onClick={() => setRoleChange(null)}
                    >
                      Отмена
                    </button>
                  </div>
                </fieldset>
              </form>
            )}
            {captain && (
              <>
                <form onSubmit={invite} className="invite-player-form">
                  <fieldset disabled={busy || team.roster_locked}>
                    <legend>Пригласить игрока</legend>
                    <RosterField
                      id="invite-player"
                      label="Ник игрока"
                      member={player}
                      captainId={user.id}
                      onChange={setPlayer}
                      registeredOnly
                    />
                    <p className="field-hint">
                      Выберите зарегистрированного игрока из поиска. В состав он войдёт только после
                      принятия приглашения.
                    </p>
                    <div className="form-row">
                      <div className="field">
                        <label htmlFor="invite-role">Роль в составе</label>
                        <select
                          id="invite-role"
                          value={role}
                          onChange={(event) => setRole(event.target.value)}
                        >
                          <option value="main">Основной игрок</option>
                          <option value="sub">Запасной</option>
                        </select>
                      </div>
                      <button className="button">Отправить приглашение</button>
                    </div>
                  </fieldset>
                </form>
                <h3>Ждут ответа</h3>
                {!inviteError && !waiting.length && (
                  <p className="muted">
                    Нет приглашений без ответа. Принявшие игроки уже в составе выше.
                  </p>
                )}
                {inviteError && (
                  <p className="error-message" role="alert">
                    Не удалось загрузить приглашения.{" "}
                    <button className="text-link" onClick={() => setOutgoingAttempt((n) => n + 1)}>
                      Повторить
                    </button>
                  </p>
                )}
                <ul className="team-rows">
                  {waiting.map((item) => (
                    <li className="team-row" key={item.id}>
                      <PlayerAvatar player={item.player} size="md" />
                      <div className="team-row-text">
                        <strong>{item.player.nickname}</strong>
                        <span className="muted">
                          {roles[item.role]} · {statuses[item.status]}
                        </span>
                      </div>
                      <button
                        className="button button-secondary button-small"
                        disabled={busy}
                        onClick={() =>
                          act(() => api.cancelInvitation(item.id), "Приглашение отменено")
                        }
                      >
                        Отменить
                      </button>
                    </li>
                  ))}
                </ul>
                {team.roster_ready && (
                  <Link className="button" href="/">
                    Выбрать турнир
                  </Link>
                )}
              </>
            )}
          </section>
        )}
      </div>
    </section>
  );
}
