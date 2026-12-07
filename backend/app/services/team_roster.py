from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.team import Team
from app.models.team_invitation import TeamInvitation
from app.models.team_member import TeamMember
from app.models.tournament import Tournament
from app.models.tournament_team import TournamentTeam


def roster_locked(db: Session, team_id: int) -> bool:
    return (
        db.scalar(
            select(TournamentTeam.id)
            .join(
                Tournament,
                Tournament.id == TournamentTeam.tournament_id,
            )
            .where(
                TournamentTeam.team_id == team_id,
                TournamentTeam.status.in_(("pending", "approved")),
                Tournament.status.in_(("registration", "closed", "running")),
            )
            .limit(1)
        )
        is not None
    )


def ensure_editable(db: Session, team_id: int) -> None:
    if roster_locked(db, team_id):
        raise HTTPException(
            409, "Состав нельзя менять: у команды есть действующая заявка на турнир"
        )


def pending_count(db: Session, team_id: int) -> int:
    return db.scalar(
        select(func.count())
        .select_from(TeamInvitation)
        .where(
            TeamInvitation.team_id == team_id,
            TeamInvitation.status == "pending",
        )
    )


def roster_ready(db: Session, team: Team) -> bool:
    members = db.scalars(select(TeamMember).where(TeamMember.team_id == team.id)).all()
    return (
        sum(m.role == "captain" and m.user_id == team.captain_id for m in members) == 1
        and sum(m.role == "main" for m in members) == 4
        and sum(m.role == "sub" for m in members) <= 2
        and pending_count(db, team.id) == 0
    )


def ensure_ready(db: Session, team: Team) -> None:
    if not roster_ready(db, team):
        raise HTTPException(
            409,
            "Соберите команду: капитан, 4 основных игрока и до 2 запасных. "
            "Дождитесь ответа на приглашения",
        )
