"""Проверки состава, общие для подачи и одобрения заявки."""

from sqlalchemy import select
from sqlalchemy.orm import Session, aliased

from app.models.team_member import TeamMember
from app.models.tournament_team import TournamentTeam


def conflicting_player(db: Session, tournament_id: int, team_id: int) -> str | None:
    """Ник игрока, уже заявленного другой командой на этот турнир.

    Отклонённые заявки и игроки без аккаунта не занимают место в составе.
    Вызывать под блокировкой строки турнира, чтобы решения не пересекались.
    """
    current_member = aliased(TeamMember)
    other_member = aliased(TeamMember)
    return db.scalar(
        select(current_member.nickname)
        .join(other_member, other_member.user_id == current_member.user_id)
        .join(TournamentTeam, TournamentTeam.team_id == other_member.team_id)
        .where(
            current_member.team_id == team_id,
            current_member.user_id.is_not(None),
            other_member.team_id != team_id,
            TournamentTeam.tournament_id == tournament_id,
            TournamentTeam.status.in_(("pending", "approved")),
        )
        .order_by(current_member.id)
        .limit(1)
    )
