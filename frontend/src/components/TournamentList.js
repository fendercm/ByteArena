"use client";

import Link from "next/link";
import { useState } from "react";
import TournamentCard, { RunningCard } from "@/components/TournamentCard";
import { plural, shortDate } from "@/lib/dates";

const byStart = (a, b) => new Date(a.starts_at) - new Date(b.starts_at);

function OrganizerCard() {
  return (
    <article className="organizer-card">
      <span className="eyebrow">Организаторам</span>
      <h3 className="upcoming-title">Проведи свой турнир</h3>
      <p className="soft">Сетка на 4, 8 или 16 команд. Заявки команд подтверждаешь сам.</p>
      <Link className="text-link organizer-link" href="/tournaments/new">
        + Создать турнир →
      </Link>
    </article>
  );
}

export default function TournamentList({ tournaments }) {
  const [availableOnly, setAvailableOnly] = useState(false);
  const running = tournaments.filter((t) => t.status === "running").sort(byStart);
  // Скоро: идёт регистрация или она уже закрыта и турнир ждёт старта
  const soon = tournaments
    .filter((t) => t.status === "registration" || t.status === "closed")
    .sort(byStart);
  const upcoming = availableOnly
    ? soon.filter((t) => t.status === "registration" && t.teams_count < t.max_teams)
    : soon;
  const finished = tournaments.filter((t) => t.status === "finished").sort((a, b) => byStart(b, a));

  return (
    <div className="home-sections">
      <section aria-labelledby="running-title" className="home-section">
        <div className="home-section-heading">
          <h2 id="running-title">Идут сейчас</h2>
          <span className="badge badge-running">
            {running.length} {plural(running.length, ["турнир", "турнира", "турниров"])}
          </span>
        </div>
        {running.length ? (
          <div className="row-grid">
            {running.map((t) => (
              <RunningCard key={t.id} tournament={t} />
            ))}
          </div>
        ) : (
          <p className="muted">
            Сейчас никто не играет.
            {soon[0] && <> Ближайший старт — {shortDate(soon[0].starts_at)}.</>}{" "}
            {soon.length > 0 && (
              <a className="text-link" href="#upcoming-title">
                К расписанию ↓
              </a>
            )}
          </p>
        )}
      </section>

      <section aria-labelledby="upcoming-title" className="home-section">
        <div className="home-section-heading home-section-heading-split">
          <h2 id="upcoming-title">Скоро</h2>
          <div className="segmented" role="group" aria-label="Фильтр ближайших турниров">
            <button
              type="button"
              aria-pressed={!availableOnly}
              onClick={() => setAvailableOnly(false)}
            >
              Все турниры
            </button>
            <button
              type="button"
              aria-pressed={availableOnly}
              onClick={() => setAvailableOnly(true)}
            >
              Есть места
            </button>
          </div>
        </div>
        {availableOnly && !upcoming.length && soon.length > 0 ? (
          <p className="muted">
            Во всех ближайших турнирах места заняты.{" "}
            <button type="button" className="text-link" onClick={() => setAvailableOnly(false)}>
              Показать все
            </button>
          </p>
        ) : null}
        <div className="card-grid">
          {upcoming.map((t) => (
            <TournamentCard key={t.id} tournament={t} />
          ))}
          <OrganizerCard />
        </div>
      </section>

      {finished.length > 0 && (
        <section aria-labelledby="finished-title" className="home-section">
          <div className="home-section-heading">
            <h2 id="finished-title">Завершённые</h2>
          </div>
          <div className="row-grid">
            {finished.map((t) => (
              <RunningCard key={t.id} tournament={t} action="Итоги →" />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
