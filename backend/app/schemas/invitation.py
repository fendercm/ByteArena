from typing import Literal

from pydantic import BaseModel, Field

from app.schemas.common import UtcDatetime


class InvitationCreate(BaseModel):
    user_id: int = Field(gt=0)
    role: Literal["main", "sub"] = "main"


class InvitationDecision(BaseModel):
    status: Literal["accepted", "rejected"]


class MemberRoleUpdate(BaseModel):
    role: Literal["main", "sub"]
    swap_user_id: int | None = Field(default=None, gt=0)


class InvitationPlayer(BaseModel):
    id: int
    nickname: str
    avatar_url: str | None = None


class InvitationOut(BaseModel):
    id: int
    team_id: int
    team_name: str
    captain: InvitationPlayer
    player: InvitationPlayer
    role: Literal["main", "sub"]
    status: Literal["pending", "accepted", "rejected", "cancelled"]
    created_at: UtcDatetime


class InvitationList(BaseModel):
    items: list[InvitationOut]
    total: int
