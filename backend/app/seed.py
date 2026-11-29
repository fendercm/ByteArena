"""Тестовые данные: cd backend && python -m app.seed.

В Docker: docker compose exec backend python -m app.seed
Свой аккаунт организатором демо-турниров (чтобы открыть панель организатора):
    docker compose exec backend python -m app.seed --organizer <ваш id из /api/me>
Миграции должны быть применены заранее. Скрипт только добавляет демоданные.
"""

import argparse
import random
from datetime import UTC, datetime, timedelta

from sqlalchemy import exists, select, text
from sqlalchemy.orm import Session

from app.db import SessionLocal
from app.models import Match, Team, TeamMember, Tournament, TournamentTeam, User
from app.services.bracket import next_slot, save_bracket

TEAM_NAMES = [
    "Night Wolves",
    "Frostbyte",
    "Red Phoenix",
    "Shadow Protocol",
    "Iron Titans",
    "Blue Vipers",
    "Storm Riders",
    "Pixel Force",
]

# (название, статус, старт через N дней, подтверждено, ждут, отклонено, сыграно раундов).
# Сыграно: None — сетки нет; 0 — сетка без матчей; 1.5 — первый раунд и половина второго.
EXAMPLES = [
    ("Arena Cup", "running", 0, 8, 0, 0, 1.5),
    ("Friday Night Clash", "running", 0, 8, 0, 0, 0.5),
    ("Five Teams Cup", "running", 0, 5, 0, 0, 0.5),
    ("Autumn Cup", "finished", -7, 8, 0, 0, 3),
    ("Ready to Start", "closed", 1, 5, 0, 1, None),
    ("Weekend Cup", "registration", 3, 6, 0, 0, None),
    ("Rookie Rush", "registration", 5, 4, 0, 0, None),
    ("Waiting for Decisions", "registration", 6, 3, 2, 1, None),
    ("November Open", "registration", 7, 8, 0, 0, None),
]


def _play(db: Session, match: Match, rng: random.Random) -> None:
    """Сыграть матч, как организатор в панели: счёт, победитель, переход в следующий матч."""
    winner_first = rng.random() < 0.6
    loser_score = rng.randint(3, 11)
    match.score1, match.score2 = (13, loser_score) if winner_first else (loser_score, 13)
    match.winner_id = match.team1_id if winner_first else match.team2_id
    match.status = "finished"
    if match.next_match_id:
        following = db.get(Match, match.next_match_id)
        setattr(following, next_slot(match.round, match.position)[2], match.winner_id)
    db.flush()


def _bracket(db: Session, tournament: Tournament, status: str, rounds_played: float) -> int:
    """Построить сетку и сыграть часть матчей; существующую не трогает. Вернёт число матчей."""
    if db.scalar(select(exists().where(Match.tournament_id == tournament.id))):
        return 0
    rng = random.Random(tournament.id)  # одинаковая сетка при каждом пересоздании базы
    tournament.status = "closed"  # save_bracket строит сетку только после закрытия регистрации
    matches = save_bracket(db, tournament, rng=rng)
    for round_ in sorted({match.round for match in matches}):
        playable = [m for m in matches if m.round == round_ and m.status != "finished"]
        if round_ <= rounds_played:
            to_play = playable
        elif round_ - 1 < rounds_played:
            to_play = playable[: max(1, int(len(playable) * (rounds_played % 1)))]
        else:
            to_play = []
        for match in to_play:
            if match.team1_id and match.team2_id:
                _play(db, match, rng)
    tournament.status = status
    db.flush()
    return len(matches)


def seed_data(db: Session, organizer_id: int | None = None) -> dict[str, int]:
    """Вызывать внутри транзакции. Существующие записи сохраняются без изменений.
    organizer_id — сделать этого игрока организатором всех демо-турниров."""
    # Не допускаем дубликаты команд и турниров при одновременном запуске в PostgreSQL.
    if db.get_bind().dialect.name == "postgresql":
        db.execute(text("SELECT pg_advisory_xact_lock(728431029)"))

    counts = dict(users=0, teams=0, members=0, tournaments=0, registrations=0, matches=0)
    players = []
    for number in range(41):
        discord_id = f"bytearena-demo-{number:02}"
        user = db.scalar(select(User).where(User.discord_id == discord_id))
        if user is None:
            user = User(discord_id=discord_id, nickname=f"DemoPlayer{number:02}")
            db.add(user)
            db.flush()
            counts["users"] += 1
        players.append(user)

    teams = []
    for number, team_name in enumerate(TEAM_NAMES):
        roster = players[number * 5 + 1 : number * 5 + 6]
        name = f"{team_name} [DEMO]"
        team = db.scalar(select(Team).where(Team.name == name, Team.captain_id == roster[0].id))
        if team is None:
            # раньше демо-команды звались «ByteArena Demo Team N»: переименовываем, не дублируем
            team = db.scalar(
                select(Team).where(
                    Team.name == f"ByteArena Demo Team {number + 1}",
                    Team.captain_id == roster[0].id,
                )
            )
            if team is not None:
                team.name = name
        if team is None:
            team = Team(name=name, captain_id=roster[0].id)
            db.add(team)
            db.flush()
            counts["teams"] += 1
        for position, player in enumerate(roster):
            member = db.scalar(
                select(TeamMember).where(
                    TeamMember.team_id == team.id, TeamMember.user_id == player.id
                )
            )
            if member is None:
                db.add(
                    TeamMember(
                        team_id=team.id,
                        user_id=player.id,
                        nickname=player.nickname,
                        role="captain" if position == 0 else "main",
                    )
                )
                counts["members"] += 1
        teams.append(team)

    organizer = organizer_id or players[0].id
    now = datetime.now(UTC).replace(second=0, microsecond=0)
    for title, status, days, approved, pending, rejected, played in EXAMPLES:
        name = f"[DEMO] {title}"
        tournament = db.scalar(select(Tournament).where(Tournament.title == name))
        if tournament is None:
            tournament = Tournament(
                title=name,
                description="Демонстрационный турнир для проверки интерфейса ByteArena.",
                game="cs2",
                starts_at=now + timedelta(days=days),
                max_teams=8,
                rules="5×5. Single elimination. BO1.",
                status=status,
                organizer_id=organizer,
            )
            db.add(tournament)
            db.flush()
            counts["tournaments"] += 1
        elif organizer_id is not None:
            tournament.organizer_id = organizer_id
        statuses = ["approved"] * approved + ["pending"] * pending + ["rejected"] * rejected
        for team, registration_status in zip(teams, statuses, strict=False):
            registration = db.scalar(
                select(TournamentTeam).where(
                    TournamentTeam.tournament_id == tournament.id,
                    TournamentTeam.team_id == team.id,
                )
            )
            if registration is None:
                db.add(
                    TournamentTeam(
                        tournament_id=tournament.id, team_id=team.id, status=registration_status
                    )
                )
                counts["registrations"] += 1
        # При autoflush=False следующие запросы должны видеть добавленные связи.
        db.flush()
        if played is not None:
            counts["matches"] += _bracket(db, tournament, status, played)
    return counts


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Демонстрационные турниры ByteArena")
    parser.add_argument(
        "--organizer", type=int, help="id игрока, который станет организатором демо-турниров"
    )
    args = parser.parse_args()
    with SessionLocal.begin() as session:
        if args.organizer is not None and session.get(User, args.organizer) is None:
            raise SystemExit(f"Игрок с id {args.organizer} не найден")
        created = seed_data(session, organizer_id=args.organizer)
    print("Добавлено: " + ", ".join(f"{name}={count}" for name, count in created.items()))
