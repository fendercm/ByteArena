"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import DiscordLink from "@/components/DiscordLink";
import TournamentList from "@/components/TournamentList";
import { NextStartCard } from "@/components/TournamentCard";
import { getTournaments } from "@/lib/api";
import "@/app/home.css";

// Закрытые и завершённые тоже нужны: иначе после закрытия регистрации турнир пропадает с главной
const statuses = ["running", "registration", "closed", "finished"];

function Hero({ next }) {
  return (
    <section className="hero">
      <div className="hero-text">
        <p className="eyebrow">Командный киберспорт · Сетка на выбывание</p>
        <h1 className="hero-title">Турниры для твоей команды</h1>
        <p className="hero-lead">
          Собери команду, подай заявку и сыграй сетку на выбывание. Или проведи свой турнир.
        </p>
        <div className="hero-actions">
          <Link href="/tournaments/new" className="button button-secondary button-large">
            + Создать турнир
          </Link>
          <DiscordLink className="text-link">Наш Discord →</DiscordLink>
        </div>
      </div>
      {next && <NextStartCard tournament={next} />}
    </section>
  );
}

function EmptyHome() {
  return (
    <section className="empty-state">
      <h2>Проведите первый турнир</h2>
      <p>Сейчас нет ни одного турнира. Создайте свой — сетка на 4, 8 или 16 команд.</p>
      <div className="empty-state-actions">
        <Link className="button" href="/tournaments/new">
          Создать турнир
        </Link>
        <DiscordLink className="button button-secondary">Наш Discord</DiscordLink>
      </div>
    </section>
  );
}

export default function HomeTournaments() {
  const [tournaments, setTournaments] = useState([]);
  const [state, setState] = useState("loading");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setState("loading");
    getTournaments(statuses, controller.signal).then(
      (data) => {
        if (controller.signal.aborted) return;
        setTournaments(data.items);
        setState("ready");
      },
      () => {
        if (!controller.signal.aborted) setState("error");
      },
    );
    return () => controller.abort();
  }, [attempt]);

  // Ближайший старт — турнир с открытой регистрацией, который начнётся раньше всех
  const next = tournaments
    .filter((t) => t.status === "registration" && new Date(t.starts_at) > new Date())
    .sort((a, b) => new Date(a.starts_at) - new Date(b.starts_at))[0];

  return (
    <>
      <Hero next={state === "ready" ? next : null} />
      {state === "loading" && (
        <section className="home-sections" aria-label="Турниры" aria-busy="true">
          <p className="muted" role="status">
            Загружаем турниры…
          </p>
          <div className="card-grid" aria-hidden="true">
            {[1, 2, 3].map((id) => (
              <div className="tournament-skeleton" key={id}>
                <span />
                <span />
                <span />
              </div>
            ))}
          </div>
        </section>
      )}
      {state === "error" && (
        <section className="empty-state" role="alert">
          <h2>Не удалось загрузить турниры</h2>
          <p>Проверьте подключение к интернету и попробуйте ещё раз.</p>
          <div className="empty-state-actions">
            <button className="button" onClick={() => setAttempt((value) => value + 1)}>
              Повторить
            </button>
          </div>
        </section>
      )}
      {state === "ready" &&
        (tournaments.length ? <TournamentList tournaments={tournaments} /> : <EmptyHome />)}
    </>
  );
}
