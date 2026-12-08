from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.schemas.common import UtcDatetime

TeamMemberRole = Literal["captain", "main", "sub"]
RegistrationStatus = Literal["pending", "approved", "rejected"]


class TeamShort(BaseModel):
    """Команда в чужом ответе: в сетке, на странице матча или турнира."""

    id: int
    name: str


class MemberIn(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    nickname: str = Field(min_length=2, max_length=32)
    user_id: int | None = None
    role: Literal["main", "sub"]


class TeamMemberOut(BaseModel):
    nickname: str
    user_id: int | None
    role: TeamMemberRole


class TeamProfileCaptain(BaseModel):
    id: int
    nickname: str


class TeamProfileMember(BaseModel):
    nickname: str
    user_id: int | None
    avatar_url: str | None = None
    role: TeamMemberRole


class TeamProfileTournament(BaseModel):
    id: int
    title: str
    starts_at: UtcDatetime
    status: Literal["draft", "registration", "closed", "running", "finished"]
    application_status: RegistrationStatus
    result: Literal["champion", "eliminated", "running"] | None = None
    eliminated_round: int | None = None
    total_rounds: int | None = None  # раундов в сетке турнира; null — сетки нет


class TeamProfile(BaseModel):
    """Публичный профиль команды, её состав и история заявок на турниры."""

    id: int
    name: str
    captain: TeamProfileCaptain
    members: list[TeamProfileMember]
    tournaments: list[TeamProfileTournament]


class TeamCreate(BaseModel):
    """Данные для создания команды и её состава."""

    model_config = ConfigDict(str_strip_whitespace=True)

    name: str = Field(min_length=2, max_length=32)
    members: list[MemberIn] = Field(
        default_factory=list,
        description=(
            "Необязательные приглашения: 4 основных и до 2 запасных, только с user_id. "
            "Без них создаётся команда с капитаном."
        ),
    )

    @model_validator(mode="after")
    def check_roster(self):
        main = [member for member in self.members if member.role == "main"]
        subs = [member for member in self.members if member.role == "sub"]
        if self.members and len(main) != 4:
            raise ValueError("В основном составе капитан и ещё 4 игрока")
        if len(subs) > 2:
            raise ValueError("Запасных — не больше двух")
        if any(member.user_id is None for member in self.members):
            raise ValueError(
                "Пригласите игроков с аккаунтом ByteArena: нужен user_id каждого игрока"
            )
        nicknames = [member.nickname.lower() for member in self.members]
        if len(nicknames) != len(set(nicknames)):
            raise ValueError("Ники в составе повторяются")
        return self


class TeamOut(TeamShort):
    captain_id: int
    members: list[TeamMemberOut]


class TournamentTeamsOut(BaseModel):
    items: list[TeamOut]
    total: int


class ManagedTeamMemberOut(TeamMemberOut):
    # аватарка из Discord для экрана «Моя команда»; пусто у игроков без аккаунта
    avatar_url: str | None


class ManagedTeamOut(TeamOut):
    members: list[ManagedTeamMemberOut]
    pending_invitations: int
    roster_ready: bool
    roster_locked: bool


class MyTeamsOut(BaseModel):
    """Подтверждённые команды игрока; заявку подаёт только капитан."""

    items: list[ManagedTeamOut]
    total: int


class RegistrationCreate(BaseModel):
    team_id: int


class RegistrationUpdate(BaseModel):
    status: Literal["approved", "rejected"]


class RegistrationOut(BaseModel):
    id: int
    tournament_id: int
    team_id: int
    status: RegistrationStatus
