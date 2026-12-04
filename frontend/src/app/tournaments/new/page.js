"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/AuthProvider";
import FormAside from "@/components/FormAside";
import { LoginRequired } from "@/components/PageMessage";
import { rememberCreateReturn } from "@/components/TournamentLoginLink";
import { api, fieldErrors } from "@/lib/api";
import {
  latestTournamentStart,
  moscowDate,
  moscowInputDate,
  tournamentStartError,
} from "@/lib/dates";
import { defaultGame, gameInfo, games } from "@/lib/games";
import "../tournaments.css";

const rounds = { 4: "2 раунда", 8: "3 раунда", 16: "4 раунда" };

const initial = { title: "", game: defaultGame, starts_at: "", max_teams: 8, rules: "" };
const storageKey = "bytearena-tournament-draft";

export default function CreateTournamentPage() {
  const router = useRouter();
  const { user, loading, error: authError, refresh } = useAuth();
  const [values, setValues] = useState(initial);
  const [errors, setErrors] = useState({});
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [ready, setReady] = useState(false);
  const [requiresLogin, setRequiresLogin] = useState(false);
  const submitting = useRef(false);

  useEffect(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(storageKey));
      if (saved && typeof saved === "object") {
        setValues({
          title: typeof saved.title === "string" ? saved.title : "",
          game: saved.game in games ? saved.game : defaultGame,
          starts_at: typeof saved.starts_at === "string" ? saved.starts_at : "",
          max_teams: [4, 8, 16].includes(saved.max_teams) ? saved.max_teams : 8,
          rules: typeof saved.rules === "string" ? saved.rules : "",
        });
      }
    } catch {
      /* Форма работает и при запрете sessionStorage. */
    }
    if (new URLSearchParams(window.location.search).has("auth_error")) {
      setError("Вход отменён. Войдите через Discord, чтобы продолжить.");
    }
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready) return;
    try {
      sessionStorage.setItem(storageKey, JSON.stringify(values));
    } catch {
      /* Сохранение черновика необязательно. */
    }
  }, [values, ready]);

  useEffect(() => {
    if (user) setRequiresLogin(false);
  }, [user]);

  function update(event) {
    const { name, value } = event.target;
    setValues((current) => ({ ...current, [name]: name === "max_teams" ? Number(value) : value }));
    setErrors((current) => ({ ...current, [name]: undefined }));
    setError("");
  }

  async function submit(event) {
    event.preventDefault();
    if (submitting.current) return;
    const nextErrors = {};
    if (!values.title.trim() || values.title.trim().length > 128)
      nextErrors.title = "Введите название от 1 до 128 символов";
    // datetime-local трактуем как МСК независимо от часового пояса компьютера.
    const startsAt = new Date(`${values.starts_at}:00+03:00`);
    const dateError = tournamentStartError(startsAt);
    if (dateError) nextErrors.starts_at = dateError;
    if (![4, 8, 16].includes(values.max_teams))
      nextErrors.max_teams = "Выберите 4, 8 или 16 команд";
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) {
      document.getElementById(Object.keys(nextErrors)[0])?.focus();
      return;
    }
    submitting.current = true;
    setPending(true);
    setError("");
    try {
      const tournament = await api.createTournament({
        title: values.title.trim(),
        game: values.game,
        starts_at: startsAt.toISOString(),
        max_teams: values.max_teams,
        rules: values.rules.trim() || null,
      });
      try {
        sessionStorage.removeItem(storageKey);
      } catch {
        /* Без хранения. */
      }
      router.push(`/tournaments/${tournament.id}?created=1`);
    } catch (err) {
      if (err.status === 401) {
        setRequiresLogin(true);
        setError("Сессия истекла. Войдите ещё раз — черновик сохранён в этой вкладке.");
        refresh();
      } else if (err.status === 422) {
        const fields = fieldErrors(err);
        setErrors(fields);
        setError(Object.keys(fields).length ? "Проверьте заполненные поля." : err.message);
        document.getElementById(Object.keys(fields)[0])?.focus();
      } else {
        setError(err.status ? err.message : "Не удалось связаться с сервером. Попробуйте ещё раз.");
      }
      setPending(false);
      submitting.current = false;
    }
  }

  function fieldProps(name) {
    return {
      id: name,
      name,
      value: values[name],
      onChange: update,
      "aria-invalid": Boolean(errors[name]),
      "aria-describedby": errors[name] ? `${name}-error` : undefined,
    };
  }

  // дата и время вводятся отдельно, но в черновике хранятся одной строкой YYYY-MM-DDTHH:MM
  const [date = "", time = ""] = values.starts_at.split("T");
  const now = new Date();
  const maxDate = moscowInputDate(latestTournamentStart(now));
  function updateStart(part, value) {
    const next = part === "date" ? `${value}T${time}` : `${date}T${value}`;
    setValues((current) => ({ ...current, starts_at: next }));
    setErrors((current) => ({ ...current, starts_at: undefined }));
    setError("");
  }
  const preview = new Date(`${values.starts_at}:00+03:00`);
  let previewDate = "Дата · время";
  if (date && time && Number.isFinite(preview.getTime())) {
    const at = moscowDate(preview);
    previewDate = `${at.day} ${at.month}, ${at.weekday} · ${at.time}`;
  }
  const game = gameInfo(values.game);

  if (loading || !ready)
    return (
      <p role="status" className="muted">
        Проверяем вход…
      </p>
    );
  if (authError)
    return (
      <section className="tournament-page page-stack">
        <div className="notice notice-error" role="alert">
          <p>{authError}</p>
          <button className="button button-secondary button-small" onClick={refresh}>
            Повторить
          </button>
        </div>
      </section>
    );
  if (requiresLogin)
    return (
      <LoginRequired
        eyebrow="Черновик сохранён"
        title="Войдите ещё раз, чтобы создать турнир"
        text="Сессия истекла. Всё, что вы заполнили, осталось в этой вкладке — после входа форма вернётся."
        onLogin={rememberCreateReturn}
      />
    );
  if (!user)
    return <LoginRequired title="Войдите, чтобы создать турнир" onLogin={rememberCreateReturn} />;

  return (
    <section className="tournament-page page-stack">
      <Link className="back-link" href="/">
        ← Турниры
      </Link>
      <div className="form-intro">
        <h1>Создать турнир</h1>
        <p className="soft">
          После создания откроется страница турнира — останется поделиться ссылкой.
        </p>
      </div>
      <div className="form-layout">
        <form className="panel tournament-form" onSubmit={submit} noValidate aria-busy={pending}>
          <fieldset disabled={pending}>
            <legend className="sr-only">Параметры турнира</legend>
            <div className="field">
              <label htmlFor="title">Название турнира</label>
              <input
                {...fieldProps("title")}
                maxLength={128}
                required
                placeholder="Ночной кубок Arena"
                autoComplete="off"
              />
              {errors.title && (
                <p className="field-error" id="title-error">
                  {errors.title}
                </p>
              )}
            </div>
            <div className="field">
              <label htmlFor="game">Игра</label>
              <select {...fieldProps("game")}>
                {Object.entries(games).map(([code, info]) => (
                  <option key={code} value={code}>
                    {[info.name, info.format].filter(Boolean).join(" · ")}
                  </option>
                ))}
              </select>
              {errors.game && (
                <p className="field-error" id="game-error">
                  {errors.game}
                </p>
              )}
            </div>
            <div className="form-row">
              <div className="field">
                <label htmlFor="starts_at">Дата</label>
                <input
                  id="starts_at"
                  type="date"
                  min={moscowInputDate(now)}
                  max={maxDate}
                  value={date}
                  onChange={(event) => updateStart("date", event.target.value)}
                  required
                  aria-invalid={Boolean(errors.starts_at)}
                  aria-describedby={errors.starts_at ? "starts_at-error" : undefined}
                />
              </div>
              <div className="field">
                <label htmlFor="starts_time">Время начала · МСК</label>
                <input
                  id="starts_time"
                  type="time"
                  value={time}
                  onChange={(event) => updateStart("time", event.target.value)}
                  required
                  aria-invalid={Boolean(errors.starts_at)}
                  aria-describedby={errors.starts_at ? "starts_at-error" : undefined}
                />
              </div>
            </div>
            <p className="field-hint">
              Турнир можно запланировать не более чем на два года вперёд.
            </p>
            {errors.starts_at && (
              <p className="field-error" id="starts_at-error">
                {errors.starts_at}
              </p>
            )}
            <fieldset className="choice-field" id="max_teams">
              <legend>Количество команд</legend>
              <div className="choice-grid">
                {[4, 8, 16].map((count) => (
                  <label
                    key={count}
                    className={`choice${values.max_teams === count ? " is-checked" : ""}`}
                  >
                    <input
                      type="radio"
                      name="max_teams"
                      value={count}
                      checked={values.max_teams === count}
                      onChange={update}
                    />
                    <span className="choice-value">{count}</span>
                    <span className="choice-note">{rounds[count]}</span>
                  </label>
                ))}
              </div>
              {errors.max_teams && (
                <p className="field-error" id="max_teams-error">
                  {errors.max_teams}
                </p>
              )}
            </fieldset>
            <div className="field">
              <label htmlFor="rules">
                Правила <span className="muted">· необязательно</span>
              </label>
              <textarea
                {...fieldProps("rules")}
                rows={5}
                placeholder="Формат матчей, время ожидания и другие условия"
              />
              {errors.rules && (
                <p className="field-error" id="rules-error">
                  {errors.rules}
                </p>
              )}
            </div>
          </fieldset>
          {error && (
            <p className="error-message" role="alert">
              {error}
            </p>
          )}
          <div className="form-actions">
            <span className="muted">Черновик сохраняется в этой вкладке</span>
            <button className="button button-large" type="submit" disabled={pending}>
              {pending ? "Создаём…" : "Создать турнир"}
            </button>
          </div>
        </form>
        <FormAside
          heading="Так турнир увидят игроки"
          date={previewDate}
          badge={<span className="badge badge-registration">Регистрация</span>}
          title={values.title.trim() || "Название турнира"}
          meta={[game.short, game.format, "на выбывание"].filter(Boolean).join(" · ")}
          tournament={{ teams_count: 0, max_teams: values.max_teams }}
          steps={[
            "Команды подают заявки, вы подтверждаете или отклоняете их.",
            "Закрываете регистрацию — от двух подтверждённых команд.",
            "Запускаете турнир: сетка строится сама, счёт вносите вы.",
          ]}
        />
      </div>
    </section>
  );
}
