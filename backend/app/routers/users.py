from fastapi import APIRouter, HTTPException, Query, status
from sqlalchemy import or_, select

from app.auth.dependencies import CurrentUser
from app.db import DbSession
from app.models.team import Team
from app.models.team_member import TeamMember
from app.models.tournament import Tournament
from app.models.tournament_team import TournamentTeam
from app.models.user import User
from app.schemas.auth import UserMeOut
from app.schemas.common import ErrorOut
from app.schemas.team import ManagedTeamMemberOut, ManagedTeamOut, MyTeamsOut, TeamShort
from app.schemas.user import TournamentProfileOut, UserProfileOut, UserSearchOut
from app.services.team_roster import pending_count, roster_locked, roster_ready
from app.services.tournament_result import get_tournament_result

router = APIRouter(prefix="", tags=["users"])


@router.get(
    "/users/search",
    response_model=list[UserSearchOut],
    summary="Поиск игроков",
    description=(
        "Подсказки по нику вместе с командой игрока. "
        "Для запроса короче двух символов возвращается пустой список."
    ),
)
def search_users(
    db: DbSession,
    q: str = Query(default="", description="Поисковая строка; минимум 2 символа для подсказок."),
) -> list[UserSearchOut]:
    """Найти игроков по началу ника; символы LIKE в запросе считаются обычным текстом."""
    q = q.strip()
    if len(q) < 2:
        return []
    safe = q.replace("\\", "\\\\").replace("%", r"\%").replace("_", r"\_")
    users = db.scalars(
        select(User)
        .where(User.nickname.ilike(f"{safe}%", escape="\\"))
        .order_by(User.nickname)
        .limit(10)
    ).all()
    # команды всех найденных игроков одним запросом, а не по запросу на каждого
    teams = _users_teams(db, [user.id for user in users])
    return [
        UserSearchOut(
            id=user.id,
            nickname=user.nickname,
            avatar_url=user.avatar_url,
            team=teams.get(user.id),
        )
        for user in users
    ]


def _users_teams(db: DbSession, user_ids: list[int]) -> dict[int, TeamShort]:
    """Команды игроков одним запросом: {user_id: команда}. Если у игрока несколько команд,
    берём самую раннюю; игрока без команды в словаре нет."""
    if not user_ids:
        return {}
    rows = db.execute(
        select(TeamMember.user_id, Team.id, Team.name)
        .join(Team, Team.id == TeamMember.team_id)
        .where(TeamMember.user_id.in_(user_ids))
        .order_by(Team.id)
    )
    teams: dict[int, TeamShort] = {}
    for user_id, team_id, name in rows:
        teams.setdefault(user_id, TeamShort(id=team_id, name=name))
    return teams


def _user_team(db: DbSession, user_id: int) -> TeamShort | None:
    """Команда одного игрока, правило то же: самая ранняя."""
    return _users_teams(db, [user_id]).get(user_id)


@router.get("/me", response_model=UserMeOut, responses={401: {"model": ErrorOut}})
def read_me(user: CurrentUser, db: DbSession) -> UserMeOut:
    """Кто сейчас вошёл и его команда. Без входа — 401."""
    return UserMeOut(
        id=user.id,
        nickname=user.nickname,
        avatar_url=user.avatar_url,
        team=_user_team(db, user.id),
    )


ROLE_ORDER = {"captain": 0, "main": 1, "sub": 2}


@router.get("/me/teams", response_model=MyTeamsOut, responses={401: {"model": ErrorOut}})
def read_my_teams(user: CurrentUser, db: DbSession) -> MyTeamsOut:
    """Все подтверждённые команды игрока с готовностью состава.
    Для заявки frontend выбирает только команды, где вошедший — капитан.
    """
    teams = db.scalars(
        select(Team)
        .where(
            or_(
                Team.captain_id == user.id,
                Team.id.in_(select(TeamMember.team_id).where(TeamMember.user_id == user.id)),
            )
        )
        .order_by(Team.id)
    ).all()
    members: dict[int, list[TeamMember]] = {team.id: [] for team in teams}
    avatars: dict[int, str | None] = {}
    if teams:
        rows = db.execute(
            select(TeamMember, User.avatar_url)
            .outerjoin(User, User.id == TeamMember.user_id)
            .where(TeamMember.team_id.in_(members))
        )
        for member, avatar_url in rows:
            members[member.team_id].append(member)
            avatars[member.id] = avatar_url
    items = [
        ManagedTeamOut(
            id=team.id,
            name=team.name,
            captain_id=team.captain_id,
            pending_invitations=pending_count(db, team.id),
            roster_ready=roster_ready(db, team),
            roster_locked=roster_locked(db, team.id),
            members=[
                ManagedTeamMemberOut(
                    nickname=m.nickname,
                    user_id=m.user_id,
                    role=m.role,
                    avatar_url=avatars[m.id],
                )
                for m in sorted(members[team.id], key=lambda m: (ROLE_ORDER[m.role], m.id))
            ],
        )
        for team in teams
    ]
    return MyTeamsOut(items=items, total=len(items))


@router.get(
    "/users/{user_id}",
    response_model=UserProfileOut,
    responses={404: {"model": ErrorOut}},
)
def get_user_profile(user_id: int, db: DbSession) -> UserProfileOut:
    """Публичный профиль игрока с его командой и турнирами."""
    user = db.get(User, user_id)
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Игрок не найден",
        )

    tournament_rows = db.execute(
        select(Tournament, TournamentTeam.team_id)
        .join(TournamentTeam, TournamentTeam.tournament_id == Tournament.id)
        .join(TeamMember, TeamMember.team_id == TournamentTeam.team_id)
        .where(
            TeamMember.user_id == user_id,
            TournamentTeam.status == "approved",
        )
        .order_by(Tournament.starts_at.desc())
    ).all()
    tournaments_by_id = {}
    for tournament, team_id in tournament_rows:
        tournaments_by_id.setdefault(tournament.id, (tournament, team_id))

    return UserProfileOut(
        id=user.id,
        nickname=user.nickname,
        avatar_url=user.avatar_url,
        team=_user_team(db, user_id),
        tournaments=[
            TournamentProfileOut(
                id=tournament.id,
                title=tournament.title,
                result=(outcome := get_tournament_result(db, tournament, team_id)).result,
                eliminated_round=outcome.eliminated_round,
                total_rounds=outcome.total_rounds,
            )
            for tournament, team_id in tournaments_by_id.values()
        ],
    )
