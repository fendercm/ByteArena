"use client";

import Link from "next/link";
import { useState } from "react";
import TeamAvatar from "@/components/TeamAvatar";
import { teamStatus } from "@/lib/bracket";

const order = { champion: 0, playing: 1, finalist: 2, eliminated: 3 };

// Подтверждённые команды турнира. После запуска у каждой видно, где она в сетке
export default function TournamentTeams({ tournament, myTeamId }) {
  const [expanded, setExpanded] = useState(false);
  const confirmed = tournament.teams
    .filter((team) => team.status === "approved")
    .map((team) => ({ ...team, place: teamStatus(team.id, tournament.matches) }))
    .sort(
      (a, b) =>
        (order[a.place?.kind] ?? 9) - (order[b.place?.kind] ?? 9) ||
        (b.place?.round ?? 0) - (a.place?.round ?? 0) ||
        a.name.localeCompare(b.name),
    );

  return (
    <section className="panel teams-panel" aria-labelledby="confirmed-teams">
      <div className="panel-heading">
        <h2 id="confirmed-teams">Команды</h2>
        <span className="muted">
          {confirmed.length} из {tournament.max_teams}
        </span>
      </div>
      {confirmed.length ? (
        <ul className={`team-grid${expanded ? "" : " is-collapsed"}`}>
          {confirmed.map((team) => {
            const mine = team.id === myTeamId;
            const note = [mine && "Ваша команда", team.place?.label]
              .filter(Boolean)
              .join(" · ")
              .replace(/· Играют/, "· играют")
              .replace(/· Выбыли/, "· выбыли");
            return (
              <li key={team.id}>
                <Link href={`/teams/${team.id}`} className={`team-tile${mine ? " is-mine" : ""}`}>
                  <TeamAvatar name={team.name} accent={mine || team.place?.kind === "champion"} />
                  <span className="team-tile-text">
                    <strong>{team.name}</strong>
                    {note && <span className="muted">{note}</span>}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : null}
      {confirmed.length > 4 && !expanded && (
        <button
          type="button"
          className="button button-secondary team-grid-more"
          onClick={() => setExpanded(true)}
        >
          Показать все {confirmed.length} команд
        </button>
      )}
      {confirmed.length ? null : (
        <p className="muted">
          {tournament.status === "registration"
            ? "Пока ни одной подтверждённой команды. Станьте первыми."
            : "Подтверждённых команд нет."}
        </p>
      )}
    </section>
  );
}
