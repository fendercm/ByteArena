from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy.exc import IntegrityError

from app.models.match import Match
from app.models.team import Team
from app.models.team_member import TeamMember
from app.models.tournament import Tournament
from app.models.tournament_team import TournamentTeam
from app.models.user import User

TEAM = {
    "name": "Night Wolves",
    "members": [
        {"nickname": "Alpha", "user_id": 2, "role": "main"},
        {"nickname": "Bravo", "user_id": 3, "role": "main"},
        {"nickname": "Charlie", "user_id": 4, "role": "main"},
        {"nickname": "Delta", "user_id": 5, "role": "main"},
        {"nickname": "Echo", "user_id": 6, "role": "sub"},
    ],
}


def test_create_team_with_member_roles(logged_in, db) -> None:
    db.add_all(
        [
            User(discord_id="201", nickname="Verified Alpha"),
            User(discord_id="202", nickname="Verified Bravo"),
            User(discord_id="203", nickname="Unused Player"),
            User(discord_id="204", nickname="Verified Delta"),
            User(discord_id="205", nickname="Verified Echo"),
        ]
    )
    db.commit()

    response = logged_in.post("/teams", json=TEAM, headers={"X-User-Id": "999"})
    assert response.status_code == 201
    body = response.json()
    assert body["captain_id"] == 1
    assert [member["role"] for member in body["members"]] == ["captain"]
    assert body["members"][0] == {"nickname": "Organizer", "user_id": 1, "role": "captain"}
    invites = logged_in.get(f"/teams/{body['id']}/invitations").json()
    assert invites["total"] == 5
    assert all(invite["status"] == "pending" for invite in invites["items"])
    assert {invite["player"]["nickname"] for invite in invites["items"]} >= {
        "Verified Alpha",
        "Verified Bravo",
        "Verified Delta",
    }

    team = db.get(Team, body["id"])
    assert team is not None
    assert team.name == TEAM["name"]
    assert len(db.query(TeamMember).filter_by(team_id=team.id).all()) == 1


def test_get_team_returns_captain_members_and_tournaments(client, db, user) -> None:
    player = User(
        discord_id="team-member-1",
        nickname="Verified Player",
        avatar_url="https://example.com/avatar.png",
    )
    db.add(player)
    db.flush()

    team = Team(name="Night Wolves", captain_id=user.id)
    db.add(team)
    db.flush()
    db.add_all(
        [
            TeamMember(team_id=team.id, user_id=user.id, nickname=user.nickname, role="captain"),
            TeamMember(team_id=team.id, user_id=player.id, nickname=player.nickname, role="main"),
            TeamMember(team_id=team.id, user_id=None, nickname="Offline Player", role="sub"),
        ]
    )
    tournament = Tournament(
        title="Autumn Championship",
        starts_at=datetime(2026, 12, 1, 18, 0, tzinfo=UTC),
        max_teams=8,
        organizer_id=user.id,
        status="closed",
    )
    db.add(tournament)
    db.flush()
    db.add(TournamentTeam(tournament_id=tournament.id, team_id=team.id, status="approved"))
    db.commit()

    response = client.get(f"/teams/{team.id}")

    assert response.status_code == 200
    profile = response.json()
    assert profile["id"] == team.id
    assert profile["name"] == "Night Wolves"
    assert profile["captain"] == {"id": user.id, "nickname": "Organizer"}
    assert [member["role"] for member in profile["members"]] == ["captain", "main", "sub"]
    assert profile["members"][1] == {
        "nickname": "Verified Player",
        "user_id": player.id,
        "avatar_url": "https://example.com/avatar.png",
        "role": "main",
    }
    assert profile["members"][2]["user_id"] is None
    assert profile["members"][2]["avatar_url"] is None
    assert profile["tournaments"] == [
        {
            "id": tournament.id,
            "title": "Autumn Championship",
            "starts_at": "2026-12-01T18:00:00Z",
            "status": "closed",
            "application_status": "approved",
            "result": None,
            "eliminated_round": None,
            "total_rounds": None,
        }
    ]


def test_team_profile_shows_champion_and_elimination_round(client, db, user) -> None:
    team = Team(name="Night Wolves", captain_id=user.id)
    opponent = Team(name="Rivals", captain_id=user.id)
    db.add_all([team, opponent])
    db.flush()
    tournament = Tournament(
        title="Finished Cup",
        starts_at=datetime(2026, 7, 1, tzinfo=UTC),
        max_teams=4,
        organizer_id=user.id,
        status="finished",
    )
    db.add(tournament)
    db.flush()
    db.add(TournamentTeam(tournament_id=tournament.id, team_id=team.id, status="approved"))
    db.add(
        Match(
            tournament_id=tournament.id,
            round=1,
            position=1,
            team1_id=team.id,
            team2_id=opponent.id,
            score1=13,
            score2=8,
            winner_id=team.id,
            status="finished",
            next_match_id=None,
        )
    )
    db.commit()

    response = client.get(f"/teams/{team.id}")
    assert response.status_code == 200
    result = response.json()["tournaments"][0]
    assert result["result"] == "champion"
    assert result["eliminated_round"] is None


def test_team_profile_reports_round_of_elimination(client, db, user) -> None:
    team = Team(name="Night Wolves", captain_id=user.id)
    opponent = Team(name="Rivals", captain_id=user.id)
    db.add_all([team, opponent])
    db.flush()
    tournament = Tournament(
        title="Finished Cup",
        starts_at=datetime(2026, 7, 1, tzinfo=UTC),
        max_teams=4,
        organizer_id=user.id,
        status="finished",
    )
    db.add(tournament)
    db.flush()
    db.add_all(
        [
            TournamentTeam(tournament_id=tournament.id, team_id=team.id, status="approved"),
            Match(
                tournament_id=tournament.id,
                round=2,
                position=1,
                team1_id=team.id,
                team2_id=opponent.id,
                score1=8,
                score2=13,
                winner_id=opponent.id,
                status="finished",
                next_match_id=None,
            ),
        ]
    )
    db.commit()

    result = client.get(f"/teams/{team.id}").json()["tournaments"][0]
    assert result["result"] == "eliminated"
    assert result["eliminated_round"] == 2
    assert result["total_rounds"] == 2  # фронт напишет «Выбыли в финале»


@pytest.mark.parametrize("application_status", ["pending", "rejected"])
def test_team_without_approved_application_has_no_result(
    client, db, user, application_status
) -> None:
    team = Team(name="Night Wolves", captain_id=user.id)
    db.add(team)
    db.flush()
    tournament = Tournament(
        title="Running Cup",
        starts_at=datetime(2026, 7, 1, tzinfo=UTC),
        max_teams=4,
        organizer_id=user.id,
        status="running",
    )
    db.add(tournament)
    db.flush()
    db.add(TournamentTeam(tournament_id=tournament.id, team_id=team.id, status=application_status))
    db.commit()

    result = client.get(f"/teams/{team.id}").json()["tournaments"][0]
    assert result["application_status"] == application_status
    assert result["result"] is None
    assert result["eliminated_round"] is None


def test_get_unknown_team_returns_404(client) -> None:
    response = client.get("/teams/999999")

    assert response.status_code == 404
    assert response.json() == {"detail": "Команда не найдена"}


def test_create_team_requires_login(client) -> None:
    response = client.post("/teams", json=TEAM)
    assert response.status_code == 401
    assert response.json() == {"detail": "Сначала войдите через Discord"}


def test_create_team_rejects_unknown_member_user_id(logged_in) -> None:
    response = logged_in.post(
        "/teams",
        json={**TEAM, "members": [{**TEAM["members"][0], "user_id": 9999}, *TEAM["members"][1:]]},
    )

    assert response.status_code == 404
    assert response.json() == {"detail": "Игрок с ID 9999 не найден"}


def test_create_team_rejects_captain_nickname_duplicate(logged_in) -> None:
    members = [
        {**TEAM["members"][0], "nickname": "organizer", "user_id": 1},
        *TEAM["members"][1:],
    ]

    response = logged_in.post("/teams", json={**TEAM, "members": members})

    assert response.status_code == 400
    assert response.json() == {"detail": "Ник капитана не должен повторяться в составе"}


def test_create_team_validates_name_roster_and_unique_nicknames(logged_in) -> None:
    assert logged_in.post("/teams", json={**TEAM, "name": "A"}).status_code == 422
    assert logged_in.post("/teams", json={**TEAM, "name": "  "}).status_code == 422
    assert logged_in.post("/teams", json={**TEAM, "name": "x" * 33}).status_code == 422
    whitespace_nickname = {
        **TEAM,
        "members": [{**TEAM["members"][0], "nickname": "  "}, *TEAM["members"][1:]],
    }
    assert logged_in.post("/teams", json=whitespace_nickname).status_code == 422
    assert (
        logged_in.post("/teams", json={**TEAM, "members": TEAM["members"][:3]}).status_code == 422
    )
    duplicate = {
        **TEAM,
        "members": [
            TEAM["members"][0],
            {**TEAM["members"][1], "nickname": "alpha"},
            *TEAM["members"][2:],
        ],
    }
    assert logged_in.post("/teams", json=duplicate).status_code == 422
    too_many_subs = {
        **TEAM,
        "members": [
            *TEAM["members"],
            {"nickname": "Foxtrot", "role": "sub"},
            {"nickname": "Golf", "role": "sub"},
        ],
    }
    assert logged_in.post("/teams", json=too_many_subs).status_code == 422


@pytest.mark.parametrize("taken", ["Night Wolves", "night wolves", "  NIGHT WOLVES  "])
def test_create_team_rejects_taken_name_ignoring_case(logged_in, db, user, taken) -> None:
    db.add(Team(name="Night Wolves", captain_id=user.id))
    db.commit()

    response = logged_in.post("/teams", json={"name": taken})

    assert response.status_code == 409
    assert response.json() == {"detail": "Команда с таким названием уже есть"}
    assert db.query(Team).count() == 1
    assert logged_in.post("/teams", json={"name": "Night Wolves 2"}).status_code == 201


def test_database_rejects_team_names_differing_only_in_case(db, user) -> None:
    # Индекс в базе защищает и от одновременных запросов, прошедших проверку в коде
    db.add(Team(name="Night Wolves", captain_id=user.id))
    db.commit()
    db.add(Team(name="NIGHT WOLVES", captain_id=user.id))
    with pytest.raises(IntegrityError):
        db.commit()
    db.rollback()


def test_tournament_teams_returns_registered_teams(client, db, user) -> None:
    tournament, team = create_tournament_and_team(db, user)
    db.add(TournamentTeam(tournament_id=tournament.id, team_id=team.id, status="approved"))
    db.commit()

    response = client.get(f"/tournaments/{tournament.id}/teams")

    assert response.status_code == 200
    body = response.json()
    assert body["total"] == 1
    assert body["items"][0]["id"] == team.id
    assert body["items"][0]["members"]


def test_register_team_for_tournament_requires_login(client, db, user) -> None:
    tournament, team = create_tournament_and_team(db, user)
    unauthorized = client.post(
        f"/tournaments/{tournament.id}/registrations",
        json={"team_id": team.id},
    )
    assert unauthorized.status_code == 401


def test_register_team_for_tournament_uses_authenticated_user(logged_in, db, user) -> None:
    tournament, team = create_tournament_and_team(db, user)

    response = logged_in.post(
        f"/tournaments/{tournament.id}/registrations",
        json={"team_id": team.id},
    )

    assert response.status_code == 201
    body = response.json()
    assert body["tournament_id"] == tournament.id
    assert body["team_id"] == team.id
    assert body["status"] == "pending"


def test_register_team_for_tournament_rejects_non_captain(logged_in, db, user) -> None:
    tournament, _ = create_tournament_and_team(db, user)
    other_captain = User(discord_id="201", nickname="Other Captain")
    db.add(other_captain)
    db.flush()
    other_team = Team(name="Other Team", captain_id=other_captain.id)
    db.add(other_team)
    db.commit()

    response = logged_in.post(
        f"/tournaments/{tournament.id}/registrations",
        json={"team_id": other_team.id},
    )

    assert response.status_code == 403
    assert response.json() == {"detail": "Заявку подаёт капитан команды"}


def test_register_team_for_tournament_rejects_closed_registration(logged_in, db, user) -> None:
    tournament, team = create_tournament_and_team(db, user)
    tournament.status = "closed"
    db.commit()

    response = logged_in.post(
        f"/tournaments/{tournament.id}/registrations",
        json={"team_id": team.id},
    )

    assert response.status_code == 409
    assert response.json() == {"detail": "Регистрация закрыта"}


def test_register_team_for_tournament_rejects_full_tournament(logged_in, db, user) -> None:
    tournament, team = create_tournament_and_team(db, user)
    tournament.max_teams = 2
    approved_teams = [Team(name=f"Approved {index}", captain_id=user.id) for index in range(2)]
    db.add_all(approved_teams)
    db.flush()
    db.add_all(
        TournamentTeam(
            tournament_id=tournament.id,
            team_id=approved_team.id,
            status="approved",
        )
        for approved_team in approved_teams
    )
    db.commit()

    response = logged_in.post(
        f"/tournaments/{tournament.id}/registrations",
        json={"team_id": team.id},
    )

    assert response.status_code == 409
    assert response.json() == {"detail": "Мест нет"}


def test_register_team_for_tournament_rejects_duplicate_application(logged_in, db, user) -> None:
    tournament, team = create_tournament_and_team(db, user)
    db.add(TournamentTeam(tournament_id=tournament.id, team_id=team.id, status="pending"))
    db.commit()

    response = logged_in.post(
        f"/tournaments/{tournament.id}/registrations",
        json={"team_id": team.id},
    )

    assert response.status_code == 409
    assert response.json() == {"detail": "Команда уже подала заявку"}


def test_duplicate_application_is_reported_even_when_tournament_is_full(
    logged_in, db, user
) -> None:
    tournament, team = create_tournament_and_team(db, user)
    tournament.max_teams = 2
    db.add(TournamentTeam(tournament_id=tournament.id, team_id=team.id, status="pending"))
    approved_teams = [Team(name=f"Approved {index}", captain_id=user.id) for index in range(2)]
    db.add_all(approved_teams)
    db.flush()
    db.add_all(
        TournamentTeam(tournament_id=tournament.id, team_id=approved.id, status="approved")
        for approved in approved_teams
    )
    db.commit()

    response = logged_in.post(
        f"/tournaments/{tournament.id}/registrations",
        json={"team_id": team.id},
    )

    assert response.status_code == 409
    assert response.json() == {"detail": "Команда уже подала заявку"}


def test_register_team_for_tournament_rejects_player_in_another_team(logged_in, db, user) -> None:
    tournament, team = create_tournament_and_team(db, user)
    shared_player = User(discord_id="201", nickname="Shared Player")
    db.add(shared_player)
    db.flush()
    other_team = Team(name="Another Team", captain_id=user.id)
    db.add(other_team)
    db.flush()
    db.add_all(
        [
            TeamMember(
                team_id=team.id,
                user_id=shared_player.id,
                nickname=shared_player.nickname,
                role="main",
            ),
            TeamMember(
                team_id=other_team.id,
                user_id=shared_player.id,
                nickname=shared_player.nickname,
                role="main",
            ),
            TournamentTeam(
                tournament_id=tournament.id,
                team_id=other_team.id,
                status="pending",
            ),
        ]
    )
    db.commit()

    response = logged_in.post(
        f"/tournaments/{tournament.id}/registrations",
        json={"team_id": team.id},
    )

    assert response.status_code == 409
    assert response.json() == {"detail": "Игрок Shared Player уже заявлен в другой команде"}


def test_my_registration_requires_login(client, db, user) -> None:
    tournament, _ = create_tournament_and_team(db, user)
    assert client.get(f"/tournaments/{tournament.id}/my-registration").status_code == 401


def test_my_registration_uses_authenticated_user(logged_in, db, user) -> None:
    tournament, team = create_tournament_and_team(db, user)
    registration = TournamentTeam(
        tournament_id=tournament.id,
        team_id=team.id,
        status="approved",
    )
    db.add(registration)
    db.commit()

    response = logged_in.get(f"/tournaments/{tournament.id}/my-registration")

    assert response.status_code == 200
    assert response.json() == {
        "id": registration.id,
        "tournament_id": tournament.id,
        "team_id": team.id,
        "status": "approved",
    }


def create_tournament_and_team(db, organizer: User, name: str = "Night Wolves"):
    tournament = Tournament(
        title="Autumn Cup",
        starts_at=datetime.now(UTC) + timedelta(days=3),
        max_teams=4,
        status="registration",
        organizer_id=organizer.id,
    )
    db.add(tournament)
    db.flush()

    team = Team(name=name, captain_id=organizer.id)
    db.add(team)
    db.flush()
    db.add_all(
        [
            TeamMember(
                team_id=team.id,
                user_id=organizer.id,
                nickname=organizer.nickname,
                role="captain",
            ),
            TeamMember(team_id=team.id, nickname="Substitute", role="sub"),
        ]
    )
    db.add_all(
        [TeamMember(team_id=team.id, nickname=f"Legacy Main {i}", role="main") for i in range(4)]
    )
    db.commit()
    return tournament, team
