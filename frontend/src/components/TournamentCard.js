import Link from "next/link";
import { moscowDate, plural, shortDate, startsIn } from "@/lib/dates";
import { gameInfo } from "@/lib/games";

// Формат под названием: «CS2 · Single elimination · BO1»
export function formatLine(tournament) {
  const { short } = gameInfo(tournament.game);
  return [short, "Single elimination", "BO1"].filter(Boolean).join(" · ");
}

// Полоска заполненности: по сегменту на каждое место в сетке
export function SeatsBar({ tournament, large = false }) {
  const { teams_count: taken, max_teams: total } = tournament;
  const left = Math.max(total - taken, 0);
  return (
    <div className={`seats${large ? " seats-large" : ""}`}>
      <div className="seats-bar" aria-hidden="true">
        {Array.from({ length: total }, (_, index) => (
          <span key={index} className={index < taken ? "seat seat-taken" : "seat"} />
        ))}
      </div>
      <div className="seats-text">
        <strong>
          {taken} из {total} команд
        </strong>
        <span className="muted">
          {left ? `Осталось ${left} ${plural(left, ["место", "места", "мест"])}` : "Мест нет"}
        </span>
      </div>
    </div>
  );
}

function StartsIn({ value }) {
  const text = startsIn(value);
  return text ? <span className="chip">{text}</span> : null;
}

// Главная карточка героя: ближайший турнир с открытой регистрацией
export function NextStartCard({ tournament }) {
  const { day, month, weekdayLong, time } = moscowDate(tournament.starts_at);
  const full = tournament.teams_count >= tournament.max_teams;
  return (
    <article className="next-start" aria-labelledby="next-start-title">
      <div className="next-start-top">
        <span className="eyebrow">Ближайший старт</span>
        <span className="badge badge-registration">Регистрация</span>
      </div>
      <div className="next-start-date">
        <span className="next-start-day">{day}</span>
        <span className="next-start-when">
          <span>
            {month}, {weekdayLong} · {time} МСК
          </span>
          <StartsIn value={tournament.starts_at} />
        </span>
      </div>
      <div>
        <h2 id="next-start-title" className="next-start-title">
          <Link className="card-link" href={`/tournaments/${tournament.id}`}>
            {tournament.title}
          </Link>
        </h2>
        <p className="muted next-start-format">
          {formatLine(tournament)} · {tournament.max_teams} команд
        </p>
      </div>
      <SeatsBar tournament={tournament} large />
      <div className="next-start-actions">
        <Link
          className="button next-start-cta"
          href={`/tournaments/${tournament.id}${full ? "" : "/register"}`}
        >
          {full ? "Смотреть турнир" : "Зарегистрировать команду"}
        </Link>
        <Link className="text-link" href={`/tournaments/${tournament.id}`}>
          О турнире →
        </Link>
      </div>
    </article>
  );
}

// Идущий или завершённый турнир: строка со ссылкой на сетку
export function RunningCard({ tournament, action = "Смотреть сетку →" }) {
  return (
    <Link href={`/tournaments/${tournament.id}`} className="row-card">
      <span className="row-card-text">
        <span className="row-card-title">{tournament.title}</span>
        <span className="muted">
          Старт {shortDate(tournament.starts_at)} · {tournament.max_teams} команд
        </span>
      </span>
      <span className="row-card-action">{action}</span>
    </Link>
  );
}

// Ближайший турнир: крупная дата, места и кнопка заявки
export default function TournamentCard({ tournament }) {
  const { day, month, weekday, time } = moscowDate(tournament.starts_at);
  const open = tournament.status === "registration";
  const full = tournament.teams_count >= tournament.max_teams;
  return (
    <article className="upcoming-card">
      <div className="upcoming-card-top">
        <span className="upcoming-date">
          <span className="upcoming-day">{day}</span>
          <span className="upcoming-when">
            {month}, {weekday} · {time}
          </span>
        </span>
        <StartsIn value={tournament.starts_at} />
      </div>
      <div>
        <h3 className="upcoming-title">
          <Link className="card-link" href={`/tournaments/${tournament.id}`}>
            {tournament.title}
          </Link>
        </h3>
        <p className="muted upcoming-format">{formatLine(tournament)}</p>
      </div>
      <SeatsBar tournament={tournament} />
      <div className="upcoming-actions">
        {open && !full ? (
          <Link className="button button-secondary" href={`/tournaments/${tournament.id}/register`}>
            Зарегистрировать команду
          </Link>
        ) : (
          <span className="upcoming-closed">{open ? "Мест нет" : "Регистрация закрыта"}</span>
        )}
        <span className="text-link upcoming-more" aria-hidden="true">
          О турнире →
        </span>
      </div>
    </article>
  );
}
