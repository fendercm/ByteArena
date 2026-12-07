"""Полный сценарий: создать команду → пригласить → принять → заявиться."""

from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import func, select

from app.auth.security import ACCESS_TOKEN_COOKIE, create_access_token
from app.models import TeamInvitation, TeamMember, Tournament, TournamentTeam, User


def login(client, player):
    client.cookies.set(ACCESS_TOKEN_COOKIE, create_access_token(player.id))
    return client


def players(db, count=7):
    accounts = [User(discord_id=f"invited-{i}", nickname=f"Player{i}") for i in range(count)]
    db.add_all(accounts)
    db.commit()
    return accounts


def create(client, captain, title="Arena Five"):
    response = login(client, captain).post("/teams", json={"name": title})
    assert response.status_code == 201, response.text
    return response.json()


def invite(client, captain, team, player, role="main"):
    return login(client, captain).post(
        f"/teams/{team['id']}/invitations", json={"user_id": player.id, "role": role}
    )


def answer(client, player, invitation, decision="accepted"):
    return login(client, player).patch(
        f"/team-invitations/{invitation['id']}", json={"status": decision}
    )


def cup(db, organizer, status="registration"):
    tournament = Tournament(
        title="Invitations cup",
        organizer_id=organizer.id,
        starts_at=datetime.now(UTC) + timedelta(days=1),
        max_teams=4,
        status=status,
    )
    db.add(tournament)
    db.commit()
    return tournament


def test_full_team_workflow_and_multiple_teams(logged_in, db, user):
    members = players(db)
    team = create(logged_in, user)
    second = create(logged_in, user, "Second team")
    assert len(team["members"]) == 1
    tournament = cup(db, user)
    path = f"/tournaments/{tournament.id}/registrations"
    assert login(logged_in, user).post(path, json={"team_id": team["id"]}).status_code == 409
    sent = []
    for member in members[:4]:
        response = invite(logged_in, user, team, member)
        assert response.status_code == 201
        sent.append(response.json())
        inbox = login(logged_in, member).get("/me/invitations").json()
        assert inbox["items"][0]["team_name"] == team["name"]
        assert logged_in.get("/me/teams").json()["total"] == 0
    assert login(logged_in, user).post(path, json={"team_id": team["id"]}).status_code == 409
    assert len(logged_in.get(f"/teams/{team['id']}").json()["members"]) == 1
    for member, invitation in zip(members, sent, strict=False):
        assert answer(logged_in, member, invitation).status_code == 200
        assert logged_in.get("/me/invitations").json()["total"] == 0
        assert logged_in.get("/me/teams").json()["items"][0]["id"] == team["id"]
    owned = login(logged_in, user).get("/me/teams").json()["items"]
    assert {item["id"] for item in owned} == {team["id"], second["id"]}
    assert next(item for item in owned if item["id"] == team["id"])["roster_ready"]
    assert logged_in.post(path, json={"team_id": team["id"]}).status_code == 201
    locked = logged_in.get("/me/teams").json()["items"]
    assert next(item for item in locked if item["id"] == team["id"])["roster_locked"]
    # Обычный участник не может подать заявку от чужой команды.
    assert login(logged_in, members[0]).post(path, json={"team_id": team["id"]}).status_code == 403


@pytest.mark.parametrize("decision", ["accepted", "rejected"])
def test_only_invitee_can_answer(logged_in, db, user, decision):
    member, stranger = players(db, 2)
    team = create(logged_in, user)
    sent = invite(logged_in, user, team, member).json()
    assert answer(logged_in, stranger, sent, decision).status_code == 403
    assert answer(logged_in, member, sent, decision).status_code == 200
    assert answer(logged_in, member, sent, decision).status_code == 409
    roster = logged_in.get(f"/teams/{team['id']}").json()["members"]
    assert len(roster) == (2 if decision == "accepted" else 1)


def test_invitation_permissions_duplicates_and_cancel(logged_in, db, user):
    member, stranger = players(db, 2)
    team = create(logged_in, user)
    assert invite(logged_in, stranger, team, member).status_code == 403
    assert login(logged_in, stranger).get(f"/teams/{team['id']}/invitations").status_code == 403
    assert invite(logged_in, user, team, user).status_code == 409
    assert invite(logged_in, user, team, User(id=999999)).status_code == 404
    sent = invite(logged_in, user, team, member).json()
    assert invite(logged_in, user, team, member).status_code == 409
    assert login(logged_in, stranger).delete(f"/team-invitations/{sent['id']}").status_code == 403
    assert login(logged_in, user).delete(f"/team-invitations/{sent['id']}").status_code == 204
    assert answer(logged_in, member, sent).status_code == 409
    assert logged_in.get("/me/invitations").json()["total"] == 0
    again = invite(logged_in, user, team, member)
    assert again.status_code == 201
    assert answer(logged_in, member, again.json()).status_code == 200
    assert invite(logged_in, user, team, member).status_code == 409


@pytest.mark.parametrize(("role", "capacity"), [("main", 4), ("sub", 2)])
def test_pending_invitations_reserve_slots(logged_in, db, user, role, capacity):
    members = players(db, 5)
    team = create(logged_in, user)
    sent = [invite(logged_in, user, team, member, role).json() for member in members[:capacity]]
    assert invite(logged_in, user, team, members[capacity], role).status_code == 409
    assert answer(logged_in, members[0], sent[0], "rejected").status_code == 200
    assert invite(logged_in, user, team, members[capacity], role).status_code == 201
    for member, invitation in zip(members[1:capacity], sent[1:], strict=True):
        assert answer(logged_in, member, invitation).status_code == 200


def test_member_can_leave_and_captain_can_remove(logged_in, db, user):
    member, stranger = players(db, 2)
    team = create(logged_in, user)
    sent = invite(logged_in, user, team, member).json()
    assert answer(logged_in, member, sent).status_code == 200
    path = f"/teams/{team['id']}/members/{member.id}"
    assert login(logged_in, stranger).delete(path).status_code == 403
    assert login(logged_in, member).delete(path).status_code == 204
    assert logged_in.get("/me/teams").json()["total"] == 0
    again = invite(logged_in, user, team, member).json()
    assert answer(logged_in, member, again).status_code == 200
    assert login(logged_in, user).delete(path).status_code == 204
    assert logged_in.delete(f"/teams/{team['id']}/members/{user.id}").status_code == 409


@pytest.mark.parametrize("tournament_status", ["registration", "closed", "running"])
@pytest.mark.parametrize("application_status", ["pending", "approved"])
def test_active_application_freezes_roster(
    logged_in, db, user, tournament_status, application_status
):
    member, newcomer = players(db, 2)
    team = create(logged_in, user)
    sent = invite(logged_in, user, team, member).json()
    assert answer(logged_in, member, sent).status_code == 200
    pending = invite(logged_in, user, team, newcomer).json()
    tournament = cup(db, user, tournament_status)
    registration = TournamentTeam(
        tournament_id=tournament.id, team_id=team["id"], status=application_status
    )
    db.add(registration)
    db.commit()
    assert invite(logged_in, user, team, member).status_code == 409
    assert (
        login(logged_in, user).delete(f"/teams/{team['id']}/members/{member.id}").status_code == 409
    )
    assert answer(logged_in, newcomer, pending).status_code == 409
    registration.status = "rejected"
    db.commit()
    assert answer(logged_in, newcomer, pending).status_code == 200


def test_multiple_memberships_do_not_make_player_captain(logged_in, db, user):
    member = players(db, 1)[0]
    teams = [create(logged_in, user, name) for name in ("One team", "Two teams")]
    for team in teams:
        sent = invite(logged_in, user, team, member).json()
        assert answer(logged_in, member, sent).status_code == 200
    mine = logged_in.get("/me/teams").json()
    assert mine["total"] == 2
    assert all(item["captain_id"] == user.id for item in mine["items"])


def test_new_team_cannot_add_offline_players(logged_in):
    response = logged_in.post(
        "/teams",
        json={
            "name": "No consent",
            "members": [{"nickname": f"Manual {i}", "role": "main"} for i in range(4)],
        },
    )
    assert response.status_code == 422


def test_invitation_endpoints_require_login(client):
    for method, path, body in [
        ("GET", "/me/invitations", None),
        ("GET", "/teams/1/invitations", None),
        ("POST", "/teams/1/invitations", {"user_id": 2}),
        ("PATCH", "/team-invitations/1", {"status": "accepted"}),
        ("DELETE", "/team-invitations/1", None),
        ("DELETE", "/teams/1/members/2", None),
    ]:
        assert client.request(method, path, json=body).status_code == 401


@pytest.mark.parametrize(("role", "capacity"), [("main", 4), ("sub", 2)])
def test_accepted_players_fill_role_and_block_another_invitation(
    logged_in, db, user, role, capacity
):
    accounts = players(db, capacity + 1)
    team = create(logged_in, user)
    for member in accounts[:capacity]:
        sent = invite(logged_in, user, team, member, role)
        assert sent.status_code == 201
        assert answer(logged_in, member, sent.json()).status_code == 200
    response = invite(logged_in, user, team, accounts[capacity], role)
    assert response.status_code == 409
    assert "заняты все места" in response.json()["detail"]
    assert (
        db.scalar(
            select(func.count())
            .select_from(TeamMember)
            .where(
                TeamMember.team_id == team["id"],
                TeamMember.role == role,
            )
        )
        == capacity
    )


@pytest.mark.parametrize(
    ("main_count", "sub_count", "pending_sub", "has_captain", "expected"),
    [
        (0, 0, False, True, 409),
        (3, 0, False, True, 409),
        (3, 2, False, True, 409),
        (4, 0, False, True, 201),
        (4, 2, False, True, 201),
        (4, 0, True, True, 409),
        (5, 0, False, True, 409),
        (4, 3, False, True, 409),
        (4, 0, False, False, 409),
    ],
)
def test_registration_checks_roster_on_server(
    logged_in,
    db,
    user,
    main_count,
    sub_count,
    pending_sub,
    has_captain,
    expected,
):
    accounts = players(db, main_count + sub_count + 1)
    team = create(logged_in, user)
    # Seed legacy/corrupted rosters directly, including states the invitation API forbids.
    # This proves registration validates independently of the browser and invite endpoint.
    for index, member in enumerate(accounts[: main_count + sub_count]):
        db.add(
            TeamMember(
                team_id=team["id"],
                user_id=member.id,
                nickname=member.nickname,
                role="main" if index < main_count else "sub",
            )
        )
    if not has_captain:
        captain = db.scalar(
            select(TeamMember).where(
                TeamMember.team_id == team["id"],
                TeamMember.role == "captain",
            )
        )
        db.delete(captain)
    db.commit()
    if pending_sub:
        assert invite(logged_in, user, team, accounts[-1], "sub").status_code == 201
    tournament = cup(db, user)
    response = login(logged_in, user).post(
        f"/tournaments/{tournament.id}/registrations",
        json={"team_id": team["id"]},
    )
    assert response.status_code == expected
    if expected == 409:
        assert "Соберите команду" in response.json()["detail"]
    assert db.scalar(
        select(func.count())
        .select_from(TournamentTeam)
        .where(
            TournamentTeam.tournament_id == tournament.id,
        )
    ) == (1 if expected == 201 else 0)


@pytest.fixture
def full_roster(logged_in, db, user):
    team = create(logged_in, user)
    members = players(db, 8)
    db.add_all(
        [
            TeamMember(
                team_id=team["id"],
                user_id=member.id,
                nickname=member.nickname,
                role="main" if index < 4 else "sub",
            )
            for index, member in enumerate(members[:6])
        ]
    )
    db.commit()
    return team, members


def member_roles(client, team):
    return {
        member["user_id"]: member["role"]
        for member in client.get(f"/teams/{team['id']}").json()["members"]
    }


def test_full_roster_swaps_roles_atomically(logged_in, user, full_roster):
    team, members = full_roster
    before = member_roles(logged_in, team)
    response = logged_in.patch(
        f"/teams/{team['id']}/members/{members[0].id}",
        json={"role": "sub", "swap_user_id": members[4].id},
    )
    assert response.status_code == 204
    after = member_roles(logged_in, team)
    assert after == {**before, members[0].id: "sub", members[4].id: "main"}
    assert after[user.id] == "captain"
    assert logged_in.get("/me/teams").json()["items"][0]["roster_ready"]


def test_single_role_change_respects_capacity_and_readiness(logged_in, full_roster):
    team, members = full_roster
    path = f"/teams/{team['id']}/members/{members[0].id}"
    before = member_roles(logged_in, team)
    assert logged_in.patch(path, json={"role": "sub"}).status_code == 409
    assert (
        logged_in.patch(
            f"/teams/{team['id']}/members/{members[4].id}", json={"role": "main"}
        ).status_code
        == 409
    )
    assert member_roles(logged_in, team) == before
    assert logged_in.delete(f"/teams/{team['id']}/members/{members[5].id}").status_code == 204
    assert logged_in.patch(path, json={"role": "sub"}).status_code == 204
    assert not logged_in.get("/me/teams").json()["items"][0]["roster_ready"]
    assert logged_in.patch(path, json={"role": "main"}).status_code == 204
    assert logged_in.get("/me/teams").json()["items"][0]["roster_ready"]


def test_role_change_respects_pending_invitation_slots(logged_in, db, full_roster):
    team, members = full_roster
    db.delete(
        db.scalar(
            select(TeamMember).where(
                TeamMember.team_id == team["id"],
                TeamMember.user_id == members[5].id,
            )
        )
    )
    db.add(TeamInvitation(team_id=team["id"], user_id=members[6].id, role="sub"))
    db.commit()
    response = logged_in.patch(f"/teams/{team['id']}/members/{members[0].id}", json={"role": "sub"})
    assert response.status_code == 409


@pytest.mark.parametrize("kind", ["self", "same_role", "captain", "missing", "invalid_role"])
def test_invalid_role_swaps_do_not_change_roster(logged_in, user, full_roster, kind):
    team, members = full_roster
    swap = {
        "self": members[0].id,
        "same_role": members[1].id,
        "captain": user.id,
        "missing": members[7].id,
        "invalid_role": members[4].id,
    }[kind]
    before = member_roles(logged_in, team)
    response = logged_in.patch(
        f"/teams/{team['id']}/members/{members[0].id}",
        json={"role": "captain" if kind == "invalid_role" else "sub", "swap_user_id": swap},
    )
    assert response.status_code == (
        422 if kind == "invalid_role" else 404 if kind == "missing" else 409
    )
    assert member_roles(logged_in, team) == before


def test_role_change_requires_captain(logged_in, user, full_roster):
    team, members = full_roster
    path = f"/teams/{team['id']}/members/{members[0].id}"
    assert login(logged_in, members[0]).patch(path, json={"role": "sub"}).status_code == 403
    assert (
        login(logged_in, user)
        .patch(f"/teams/{team['id']}/members/{user.id}", json={"role": "sub"})
        .status_code
        == 409
    )
    logged_in.cookies.clear()
    assert logged_in.patch(path, json={"role": "sub"}).status_code == 401


@pytest.mark.parametrize("tournament_status", ["registration", "closed", "running"])
@pytest.mark.parametrize("application_status", ["pending", "approved"])
def test_role_swaps_are_blocked_after_application(
    logged_in, db, user, full_roster, tournament_status, application_status
):
    team, members = full_roster
    tournament = cup(db, user, tournament_status)
    db.add(
        TournamentTeam(tournament_id=tournament.id, team_id=team["id"], status=application_status)
    )
    db.commit()
    before = member_roles(logged_in, team)
    response = logged_in.patch(
        f"/teams/{team['id']}/members/{members[0].id}",
        json={"role": "sub", "swap_user_id": members[4].id},
    )
    assert response.status_code == 409
    assert member_roles(logged_in, team) == before
