from typing import Literal

from pydantic import BaseModel, Field

from app.schemas.team import TeamShort


class UserSearchOut(BaseModel):
    id: int
    nickname: str
    avatar_url: str | None = None
    # команда игрока, чтобы в подсказках было видно, где он уже играет; без команды — null
    team: TeamShort | None = None


class TournamentProfileOut(BaseModel):
    id: int
    title: str
    result: Literal["champion", "eliminated", "running"] | None = None
    eliminated_round: int | None = None
    total_rounds: int | None = None  # раундов в сетке турнира; null — сетки нет


class UserProfileOut(BaseModel):
    id: int
    nickname: str
    avatar_url: str | None = None
    team: TeamShort | None = None
    tournaments: list[TournamentProfileOut] = Field(default_factory=list)
