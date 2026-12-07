"""Team invitations: players join only after accepting.

Revision ID: d8a21f6c907e
Revises: c4f2a91d7e30
"""

from alembic import op
import sqlalchemy as sa

revision = "d8a21f6c907e"
down_revision = "c4f2a91d7e30"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # Existing rosters are untouched; only new invitations need confirmation.
    op.create_table(
        "team_invitations",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("team_id", sa.Integer(), sa.ForeignKey("teams.id", ondelete="CASCADE"), nullable=False),
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("role", sa.String(16), nullable=False),
        sa.Column("status", sa.String(16), server_default="pending", nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint("role IN ('main', 'sub')", name=op.f("ck_team_invitations_role")),
        sa.CheckConstraint("status IN ('pending', 'accepted', 'rejected', 'cancelled')", name=op.f("ck_team_invitations_status")),
    )
    op.create_index("ix_team_invitations_user_id", "team_invitations", ["user_id"])
    op.create_index("uq_team_invitations_pending", "team_invitations", ["team_id", "user_id"],
                    unique=True, postgresql_where=sa.text("status = 'pending'"),
                    sqlite_where=sa.text("status = 'pending'"))


def downgrade() -> None:
    op.drop_table("team_invitations")
