"use client";

import Link from "next/link";
import Image from "next/image";
import { use, useEffect, useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import { BrandMark } from "@/components/Brand";
import { LoadError, NotFound } from "@/components/PageMessage";
import TeamAvatar from "@/components/TeamAvatar";
import { getUserProfile } from "@/lib/api";
import { resultText } from "@/lib/results";
import "@/app/profiles.css";

function ProfileAvatar({ user }) {
  const [failedUrl, setFailedUrl] = useState(null);
  if (!user.avatar_url || user.avatar_url === failedUrl)
    return <TeamAvatar name={user.nickname} size="xl" accent letters={1} />;
  return (
    <span className="avatar avatar-xl avatar-accent player-avatar" aria-hidden="true">
      <Image
        src={user.avatar_url}
        alt=""
        fill
        sizes="120px"
        unoptimized
        onError={() => setFailedUrl(user.avatar_url)}
      />
    </span>
  );
}

function ResultBadge({ tournament }) {
  const { kind, text } = resultText(tournament);
  if (kind === "champion")
    return (
      <span className="result-badge result-badge-champion">
        <BrandMark />
        Чемпион
      </span>
    );
  if (kind === "playing") return <span className="badge badge-running">{text}</span>;
  if (kind === "eliminated" || kind === "finalist")
    return <span className="result-badge">{text}</span>;
  return null;
}

export default function UserPage({ params }) {
  const { id } = use(params);
  const { user: me } = useAuth();
  const [user, setUser] = useState(null);
  const [error, setError] = useState(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setUser(null);
    setError(null);
    getUserProfile(id).then(
      (data) => !cancelled && setUser(data),
      (err) => !cancelled && setError(err),
    );
    return () => {
      cancelled = true;
    };
  }, [id, attempt]);

  if (error)
    return error.status === 404 ? (
      <NotFound title="Игрок не найден" />
    ) : (
      <LoadError title="Не удалось загрузить профиль" onRetry={() => setAttempt((n) => n + 1)} />
    );
  if (!user) return <p role="status">Загружаем профиль…</p>;

  const mine = me?.id === user.id;
  const titles = user.tournaments.filter((t) => t.result === "champion").length;
  const playing = user.tournaments.filter((t) => t.result === "running").length;

  return (
    <section className="profile-page player-page">
      <aside className="player-card">
        <ProfileAvatar user={user} />
        <div className="player-card-text">
          {mine && <span className="role-chip">Это ваш профиль</span>}
          <h1 className="identity-title">{user.nickname}</h1>
          <p className="muted">Вход через Discord</p>
        </div>
        {user.team ? (
          <Link href={`/teams/${user.team.id}`} className="player-team">
            <TeamAvatar name={user.team.name} />
            <span className="player-team-text">
              <span className="muted">Команда</span>
              <strong>{user.team.name}</strong>
            </span>
            <span aria-hidden="true" className="muted">
              →
            </span>
          </Link>
        ) : (
          <p className="muted">Пока без команды</p>
        )}
      </aside>

      <div className="player-main">
        <dl className="stat-strip">
          <div>
            <dt>Турниров</dt>
            <dd>{user.tournaments.length}</dd>
          </div>
          <div>
            <dt>Титулов</dt>
            <dd className="stat-accent">{titles}</dd>
          </div>
          <div>
            <dt>Сейчас играет</dt>
            <dd>{playing}</dd>
          </div>
        </dl>

        <section className="panel" aria-labelledby="player-history">
          <h2 id="player-history">Турниры</h2>
          {user.tournaments.length ? (
            <ul className="history">
              {user.tournaments.map((tournament) => (
                <li key={tournament.id}>
                  <Link href={`/tournaments/${tournament.id}`} className="history-row">
                    <span className="history-title">
                      <strong>{tournament.title}</strong>
                    </span>
                    <ResultBadge tournament={tournament} />
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">
              {mine
                ? "Вы ещё не играли в турнирах."
                : "Ещё не играл в турнирах. Капитан может пригласить игрока в команду."}{" "}
              <Link className="text-link" href={mine ? "/my-team" : "/"}>
                {mine ? "Собрать команду и подать заявку →" : "Ближайшие турниры →"}
              </Link>
            </p>
          )}
        </section>
      </div>
    </section>
  );
}
