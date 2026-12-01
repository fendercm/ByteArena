from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import Match, Team, TeamMember, Tournament, TournamentTeam, User
from app.seed import seed_data

EMPTY = dict(users=0, teams=0, members=0, tournaments=0, registrations=0, matches=0)


def test_seed_is_repeatable_and_keeps_existing_data(db: Session) -> None:
    existing = User(discord_id="real-player", nickname="Real player")
    db.add(existing)
    db.commit()

    created = seed_data(db)
    db.commit()
    assert created == dict(
        users=41, teams=8, members=40, tournaments=9, registrations=59, matches=28
    )
    first_dates = list(db.scalars(select(Tournament.starts_at).order_by(Tournament.id)))
    first_scores = list(db.scalars(select(Match.score1).order_by(Match.id)))

    assert seed_data(db) == EMPTY
    db.commit()
    assert db.scalar(select(func.count()).select_from(User)) == 42
    assert existing.nickname == "Real player"
    assert list(db.scalars(select(Tournament.starts_at).order_by(Tournament.id))) == first_dates
    assert list(db.scalars(select(Match.score1).order_by(Match.id))) == first_scores
    assert db.scalar(select(func.count()).select_from(TeamMember)) == 40
    assert db.scalar(select(func.count()).select_from(Team)) == 8
    assert db.scalar(select(func.count()).select_from(TournamentTeam)) == 59


def test_seed_tournaments_cover_every_stage(client, db: Session) -> None:
    seed_data(db)
    db.commit()
    by_title = {t["title"]: t for t in client.get("/tournaments").json()["items"]}
    assert all(t["starts_at"].endswith("Z") for t in by_title.values())
    assert {t["status"] for t in by_title.values()} == {
        "registration",
        "closed",
        "running",
        "finished",
    }

    # идущий турнир: первый раунд сыгран, победители уже во втором
    arena = client.get(f"/tournaments/{by_title['[DEMO] Arena Cup']['id']}").json()
    first = [m for m in arena["matches"] if m["round"] == 1]
    assert all(m["status"] == "finished" for m in first)
    semis = [m for m in arena["matches"] if m["round"] == 2]
    assert all(m["team1_id"] and m["team2_id"] for m in semis)

    # турнир на 5 команд: три прохода без игры
    five = client.get(f"/tournaments/{by_title['[DEMO] Five Teams Cup']['id']}").json()
    assert sum(m["round"] == 1 and m["team2_id"] is None for m in five["matches"]) == 3

    # завершённый: финал сыгран, у турнира есть чемпион
    autumn = client.get(f"/tournaments/{by_title['[DEMO] Autumn Cup']['id']}").json()
    final = next(m for m in autumn["matches"] if m["next_match_id"] is None)
    assert autumn["status"] == "finished" and final["winner_id"]

    # ждут запуска и решений организатора
    ready = client.get(f"/tournaments/{by_title['[DEMO] Ready to Start']['id']}").json()
    assert ready["status"] == "closed" and ready["matches"] == []
    waiting = client.get(f"/tournaments/{by_title['[DEMO] Waiting for Decisions']['id']}").json()
    assert sorted(t["status"] for t in waiting["teams"]) == ["approved"] * 3 + ["pending"] * 2 + [
        "rejected"
    ]


def test_seed_can_make_a_real_player_the_organizer(db: Session) -> None:
    me = User(discord_id="me", nickname="Me")
    db.add(me)
    db.commit()

    seed_data(db)
    seed_data(db, organizer_id=me.id)
    db.commit()

    organizers = set(db.scalars(select(Tournament.organizer_id)))
    assert organizers == {me.id}


def test_seed_renames_legacy_demo_teams_instead_of_duplicating(db: Session) -> None:
    seed_data(db)
    db.commit()
    team = db.scalar(select(Team).where(Team.name == "Night Wolves [DEMO]"))
    team.name = "ByteArena Demo Team 1"
    db.commit()

    assert seed_data(db)["teams"] == 0
    db.commit()
    assert db.scalar(select(func.count()).select_from(Team)) == 8
    assert team.name == "Night Wolves [DEMO]"


def test_seed_can_be_rolled_back_as_one_transaction(db: Session) -> None:
    seed_data(db)
    db.rollback()
    for model in (User, Team, TeamMember, Tournament, TournamentTeam, Match):
        assert db.scalar(select(func.count()).select_from(model)) == 0
