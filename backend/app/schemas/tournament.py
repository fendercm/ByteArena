from calendar import monthrange
from datetime import UTC, datetime
from typing import Literal

from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, field_validator

from app.schemas.common import UtcDatetime
from app.schemas.match import MatchOut
from app.schemas.team import TeamShort

TournamentStatus = Literal["draft", "registration", "closed", "running", "finished"]
RegistrationStatus = Literal["pending", "approved", "rejected"]
# Командные игры 5×5: состав из пяти основных и до двух запасных подходит для всех
GameCode = Literal["cs2", "dota2", "valorant", "lol"]


class TournamentCreate(BaseModel):
    """Форма создания турнира. id, status и organizer_id задаёт сервер."""

    # пробелы по краям обрезаются до проверки длины: название из одних пробелов не пройдёт
    model_config = ConfigDict(str_strip_whitespace=True)

    title: str = Field(min_length=1, max_length=128)
    description: str | None = None
    game: GameCode = "cs2"
    starts_at: AwareDatetime = Field(
        description="Будущая дата, не дальше двух лет от текущего момента"
    )
    # сетка на выбывание делится пополам без пропусков раунда только при 4, 8 и 16 командах
    max_teams: Literal[4, 8, 16]
    rules: str | None = None

    @field_validator("starts_at")
    @classmethod
    def within_booking_window(cls, value: datetime) -> datetime:
        now = datetime.now(UTC)
        if value < now:
            raise ValueError("Дата турнира не может быть в прошлом")
        # Календарные годы: для 29 февраля граница — 28 февраля через два года.
        latest = now.replace(
            year=now.year + 2, day=min(now.day, monthrange(now.year + 2, now.month)[1])
        )
        if value > latest:
            raise ValueError("Турнир можно запланировать не более чем на два года вперёд")
        return value


class TournamentOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    title: str
    description: str | None
    game: str
    starts_at: UtcDatetime
    max_teams: int
    teams_count: int  # сколько заявок одобрено; для карточки на главной
    rules: str | None
    status: TournamentStatus
    organizer_id: int
    created_at: UtcDatetime


class TournamentList(BaseModel):
    items: list[TournamentOut]
    total: int


class TournamentTeamOut(TeamShort):
    """Команда на странице турнира вместе со статусом её заявки."""

    status: RegistrationStatus


class TournamentDetail(TournamentOut):
    """Страница турнира: данные, команды и сетка. До старта matches пустой."""

    teams: list[TournamentTeamOut]
    matches: list[MatchOut]
