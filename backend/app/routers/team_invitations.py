"""Команда собирается до заявки; членство появляется после согласия игрока."""

from fastapi import APIRouter, HTTPException, Response
from sqlalchemy import func, select
from sqlalchemy.orm import Session, aliased

from app.auth.dependencies import CurrentUser
from app.db import DbSession
from app.models import Team, TeamInvitation, TeamMember, User
from app.schemas.invitation import (
    InvitationCreate,
    InvitationDecision,
    InvitationList,
    InvitationOut,
    InvitationPlayer,
    MemberRoleUpdate,
)
from app.services.team_roster import ensure_editable

router = APIRouter(tags=["team invitations"])


def captain_team(db: Session, team_id: int, user: User) -> Team:
    team = db.get(Team, team_id, with_for_update=True)
    if team is None:
        raise HTTPException(404, "Команда не найдена")
    if team.captain_id != user.id:
        raise HTTPException(403, "Это может только капитан команды")
    return team


def invitations(db: Session, *conditions) -> list[InvitationOut]:
    player, captain = aliased(User), aliased(User)
    rows = db.execute(
        select(TeamInvitation, Team, player, captain)
        .join(Team, Team.id == TeamInvitation.team_id)
        .join(player, player.id == TeamInvitation.user_id)
        .join(captain, captain.id == Team.captain_id)
        .where(*conditions)
        .order_by(TeamInvitation.id.desc())
    ).all()
    return [
        InvitationOut(
            id=invite.id,
            team_id=team.id,
            team_name=team.name,
            captain=InvitationPlayer(
                id=owner.id, nickname=owner.nickname, avatar_url=owner.avatar_url
            ),
            player=InvitationPlayer(
                id=member.id, nickname=member.nickname, avatar_url=member.avatar_url
            ),
            role=invite.role,
            status=invite.status,
            created_at=invite.created_at,
        )
        for invite, team, member, owner in rows
    ]


def ensure_slot(db: Session, team_id: int, role: str, exclude: int | None = None) -> None:
    accepted = db.scalar(
        select(func.count())
        .select_from(TeamMember)
        .where(
            TeamMember.team_id == team_id,
            TeamMember.role == role,
        )
    )
    pending = (
        select(func.count())
        .select_from(TeamInvitation)
        .where(
            TeamInvitation.team_id == team_id,
            TeamInvitation.role == role,
            TeamInvitation.status == "pending",
        )
    )
    if exclude is not None:
        pending = pending.where(TeamInvitation.id != exclude)
    if accepted + db.scalar(pending) >= (4 if role == "main" else 2):
        raise HTTPException(
            409, "В составе уже заняты все места этой роли, включая отправленные приглашения"
        )


@router.get("/me/invitations", response_model=InvitationList)
def my_invitations(user: CurrentUser, db: DbSession) -> InvitationList:
    items = invitations(db, TeamInvitation.user_id == user.id, TeamInvitation.status == "pending")
    return InvitationList(items=items, total=len(items))


@router.get("/teams/{team_id}/invitations", response_model=InvitationList)
def team_invitations(team_id: int, user: CurrentUser, db: DbSession) -> InvitationList:
    captain_team(db, team_id, user)
    items = invitations(db, TeamInvitation.team_id == team_id)
    return InvitationList(items=items, total=len(items))


@router.post("/teams/{team_id}/invitations", response_model=InvitationOut, status_code=201)
def invite_player(
    team_id: int, body: InvitationCreate, user: CurrentUser, db: DbSession
) -> InvitationOut:
    team = captain_team(db, team_id, user)
    ensure_editable(db, team.id)
    if db.get(User, body.user_id) is None:
        raise HTTPException(404, "Игрок не найден")
    if (
        body.user_id == team.captain_id
        or db.scalar(
            select(TeamMember.id).where(
                TeamMember.team_id == team.id,
                TeamMember.user_id == body.user_id,
            )
        )
        is not None
    ):
        raise HTTPException(409, "Игрок уже в составе команды")
    if (
        db.scalar(
            select(TeamInvitation.id).where(
                TeamInvitation.team_id == team.id,
                TeamInvitation.user_id == body.user_id,
                TeamInvitation.status == "pending",
            )
        )
        is not None
    ):
        raise HTTPException(409, "Приглашение этому игроку уже отправлено")
    ensure_slot(db, team.id, body.role)
    invitation = TeamInvitation(team_id=team.id, user_id=body.user_id, role=body.role)
    db.add(invitation)
    db.commit()
    return invitations(db, TeamInvitation.id == invitation.id)[0]


@router.patch("/team-invitations/{invitation_id}", response_model=InvitationOut)
def answer_invitation(
    invitation_id: int, body: InvitationDecision, user: CurrentUser, db: DbSession
) -> InvitationOut:
    invitation = db.get(TeamInvitation, invitation_id)
    if invitation is None:
        raise HTTPException(404, "Приглашение не найдено")
    if invitation.user_id != user.id:
        raise HTTPException(403, "Ответить на приглашение может только приглашённый игрок")
    db.get(Team, invitation.team_id, with_for_update=True)
    db.refresh(invitation)
    if invitation.status != "pending":
        raise HTTPException(409, "На приглашение уже ответили или капитан его отменил")
    if body.status == "accepted":
        ensure_editable(db, invitation.team_id)
        ensure_slot(db, invitation.team_id, invitation.role, exclude=invitation.id)
        if (
            db.scalar(
                select(TeamMember.id).where(
                    TeamMember.team_id == invitation.team_id,
                    TeamMember.user_id == user.id,
                )
            )
            is not None
        ):
            raise HTTPException(409, "Игрок уже в составе команды")
        db.add(
            TeamMember(
                team_id=invitation.team_id,
                user_id=user.id,
                nickname=user.nickname[:32],
                role=invitation.role,
            )
        )
    invitation.status = body.status
    db.commit()
    return invitations(db, TeamInvitation.id == invitation.id)[0]


@router.delete("/team-invitations/{invitation_id}", status_code=204)
def cancel_invitation(invitation_id: int, user: CurrentUser, db: DbSession) -> Response:
    invitation = db.get(TeamInvitation, invitation_id)
    if invitation is None:
        raise HTTPException(404, "Приглашение не найдено")
    captain_team(db, invitation.team_id, user)
    db.refresh(invitation)
    if invitation.status != "pending":
        raise HTTPException(409, "Приглашение уже обработано")
    invitation.status = "cancelled"
    db.commit()
    return Response(status_code=204)


@router.delete("/teams/{team_id}/members/{user_id}", status_code=204)
def remove_member(team_id: int, user_id: int, user: CurrentUser, db: DbSession) -> Response:
    team = db.get(Team, team_id, with_for_update=True)
    if team is None:
        raise HTTPException(404, "Команда не найдена")
    if user.id != team.captain_id and user.id != user_id:
        raise HTTPException(403, "Удалить игрока может капитан, выйти — сам игрок")
    if user_id == team.captain_id:
        raise HTTPException(409, "Капитан не может покинуть собственную команду")
    ensure_editable(db, team.id)
    member = db.scalar(
        select(TeamMember).where(
            TeamMember.team_id == team.id,
            TeamMember.user_id == user_id,
        )
    )
    if member is None:
        raise HTTPException(404, "Игрок не найден в команде")
    db.delete(member)
    db.commit()
    return Response(status_code=204)


@router.patch("/teams/{team_id}/members/{user_id}", status_code=204)
def change_member_role(
    team_id: int,
    user_id: int,
    body: MemberRoleUpdate,
    user: CurrentUser,
    db: DbSession,
) -> Response:
    team = captain_team(db, team_id, user)
    ensure_editable(db, team.id)
    member = db.scalar(
        select(TeamMember).where(
            TeamMember.team_id == team.id,
            TeamMember.user_id == user_id,
        )
    )
    if member is None:
        raise HTTPException(404, "Игрок не найден в команде")
    if member.role == "captain":
        raise HTTPException(409, "Роль капитана менять нельзя")
    if body.swap_user_id is not None:
        if body.swap_user_id == user_id or member.role == body.role:
            raise HTTPException(409, "Выберите другого игрока с противоположной ролью")
        partner = db.scalar(
            select(TeamMember).where(
                TeamMember.team_id == team.id,
                TeamMember.user_id == body.swap_user_id,
            )
        )
        if partner is None:
            raise HTTPException(404, "Игрок для обмена не найден в команде")
        if partner.role != body.role:
            raise HTTPException(409, "Для обмена нужен игрок с противоположной ролью")
        # Один коммит под блокировкой команды: полный состав меняется без
        # промежуточного переполнения, удаления участников или потери согласия.
        partner.role = member.role
    elif member.role != body.role:
        ensure_slot(db, team.id, body.role)
    member.role = body.role
    db.commit()
    return Response(status_code=204)
