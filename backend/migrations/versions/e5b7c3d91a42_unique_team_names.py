"""Team names are unique, case-insensitive.

Revision ID: e5b7c3d91a42
Revises: d8a21f6c907e
"""

from alembic import op
import sqlalchemy as sa

revision = "e5b7c3d91a42"
down_revision = "d8a21f6c907e"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # Если в базе уже есть команды с одинаковыми названиями, миграция упадёт:
    # перед обновлением их нужно переименовать или удалить вручную.
    op.create_index(
        "uq_teams_name_lower", "teams", [sa.text("lower(name)")], unique=True
    )


def downgrade() -> None:
    op.drop_index("uq_teams_name_lower", table_name="teams")
