"""Регрессии: повторное одобрение и выбор действующей заявки игрока."""

from datetime import UTC, datetime, timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth.security import ACCESS_TOKEN_COOKIE, create_access_token
from app.models import Team, TeamMember, Tournament, TournamentTeam, User


def add_cup(db: Session, organizer: User) -> Tournament:
    cup = Tournament(
        title="Review cup",
        organizer_id=organizer.id,
        max_teams=4,
        status="registration",
        starts_at=datetime.now(UTC) + timedelta(days=1),
    )
    db.add(cup)
    db.commit()
    return cup


def add_application(
    db: Session,
    cup: Tournament,
    captain: User,
    name: str,
    status: str,
) -> TournamentTeam:
    team = Team(name=name, captain_id=captain.id)
    db.add(team)
    db.flush()
    db.add(
        TeamMember(team_id=team.id, user_id=captain.id, nickname=captain.nickname, role="captain")
    )
    for index in range(4):
        db.add(TeamMember(team_id=team.id, nickname=f"{name} Player {index}", role="main"))
    application = TournamentTeam(tournament_id=cup.id, team_id=team.id, status=status)
    db.add(application)
    db.commit()
    return application


@pytest.mark.parametrize("other_status", ["pending", "approved"])
@pytest.mark.parametrize("role", ["captain", "main", "sub"])
def test_reapproval_checks_every_registered_player(
    logged_in: TestClient,
    db: Session,
    user: User,
    role: str,
    other_status: str,
) -> None:
    cup = add_cup(db, user)
    other_captain = User(discord_id="other-captain", nickname="OtherCaptain")
    shared = User(discord_id="shared-player", nickname="SharedPlayer")
    db.add_all([other_captain, shared])
    db.commit()
    first = add_application(db, cup, user, "Old", "rejected")
    other = add_application(
        db, cup, user if role == "captain" else other_captain, "New", other_status
    )
    if role != "captain":
        for application in (first, other):
            if role == "main":
                member = db.scalar(
                    select(TeamMember).where(
                        TeamMember.team_id == application.team_id,
                        TeamMember.role == "main",
                    )
                )
                member.user_id, member.nickname = shared.id, shared.nickname
            else:
                db.add(
                    TeamMember(
                        team_id=application.team_id,
                        user_id=shared.id,
                        nickname=shared.nickname,
                        role="sub",
                    )
                )
        db.commit()

    response = logged_in.patch(f"/registrations/{first.id}", json={"status": "approved"})
    assert response.status_code == 409
    assert response.json() == {
        "detail": f"Игрок {user.nickname if role == 'captain' else shared.nickname} "
        "уже заявлен в другой команде"
    }
    db.refresh(first)
    assert first.status == "rejected"

    # После отклонения конкурирующей заявки состав снова можно одобрить.
    assert (
        logged_in.patch(f"/registrations/{other.id}", json={"status": "rejected"}).status_code
        == 200
    )
    assert (
        logged_in.patch(f"/registrations/{first.id}", json={"status": "approved"}).status_code
        == 200
    )


@pytest.mark.parametrize(
    ("statuses", "expected_index"),
    [
        (["rejected", "approved"], 1),
        (["approved", "rejected"], 0),
        (["pending", "rejected"], 0),
        (["rejected", "pending"], 1),
        (["approved", "pending"], 0),
        (["rejected", "rejected"], 1),
    ],
)
def test_my_registration_prefers_active_application(
    logged_in: TestClient,
    db: Session,
    user: User,
    statuses: list[str],
    expected_index: int,
) -> None:
    cup = add_cup(db, user)
    applications = [
        add_application(db, cup, user, f"Team{i}", status) for i, status in enumerate(statuses)
    ]
    expected = applications[expected_index]
    response = logged_in.get(f"/tournaments/{cup.id}/my-registration")
    assert response.status_code == 200
    assert response.json() == {
        "id": expected.id,
        "team_id": expected.team_id,
        "tournament_id": cup.id,
        "status": expected.status,
    }


def test_replaced_application_through_public_api(
    logged_in: TestClient,
    db: Session,
    user: User,
) -> None:
    cup = add_cup(db, user)
    applications = []
    for label in ("Old", "New"):
        team = logged_in.post(
            "/teams",
            json={
                "name": f"{label} team",
            },
        )
        assert team.status_code == 201
        for index in range(4):
            player = User(discord_id=f"{label}-{index}", nickname=f"{label}Player{index}")
            db.add(player)
            db.commit()
            invitation = logged_in.post(
                f"/teams/{team.json()['id']}/invitations", json={"user_id": player.id}
            )
            assert invitation.status_code == 201
            logged_in.cookies.set(ACCESS_TOKEN_COOKIE, create_access_token(player.id))
            accepted = logged_in.patch(
                f"/team-invitations/{invitation.json()['id']}", json={"status": "accepted"}
            )
            assert accepted.status_code == 200
            logged_in.cookies.set(ACCESS_TOKEN_COOKIE, create_access_token(user.id))
        response = logged_in.post(
            f"/tournaments/{cup.id}/registrations", json={"team_id": team.json()["id"]}
        )
        assert response.status_code == 201
        application = response.json()
        applications.append(application)
        decision = "rejected" if label == "Old" else "approved"
        assert (
            logged_in.patch(
                f"/registrations/{application['id']}", json={"status": decision}
            ).status_code
            == 200
        )

    mine = logged_in.get(f"/tournaments/{cup.id}/my-registration").json()
    assert mine == {**applications[1], "status": "approved"}
    assert (
        logged_in.patch(
            f"/registrations/{applications[0]['id']}", json={"status": "approved"}
        ).status_code
        == 409
    )
    assert logged_in.get(f"/tournaments/{cup.id}").json()["teams_count"] == 1


def test_same_player_in_another_tournament_does_not_block_approval(
    logged_in: TestClient,
    db: Session,
    user: User,
) -> None:
    old_cup, new_cup = add_cup(db, user), add_cup(db, user)
    add_application(db, old_cup, user, "Old", "approved")
    application = add_application(db, new_cup, user, "New", "pending")
    assert (
        logged_in.patch(f"/registrations/{application.id}", json={"status": "approved"}).status_code
        == 200
    )
