"""add users and human decision user_id

Revision ID: 0003_add_users
Revises: 0002_add_case_label_images
Create Date: 2026-08-07

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0003_add_users"
down_revision: str | None = "0002_add_case_label_images"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "users",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("google_sub", sa.String(255), nullable=False),
        sa.Column("email", sa.String(320), nullable=False),
        sa.Column("name", sa.String(255), nullable=True),
        sa.Column("picture_url", sa.String(1024), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_users_google_sub", "users", ["google_sub"], unique=True)
    op.create_index("ix_users_email", "users", ["email"], unique=False)
    op.add_column("human_decisions", sa.Column("user_id", sa.String(36), nullable=True))
    op.create_index("ix_human_decisions_user_id", "human_decisions", ["user_id"])
    op.create_foreign_key(
        "fk_human_decisions_user_id_users",
        "human_decisions",
        "users",
        ["user_id"],
        ["id"],
    )


def downgrade() -> None:
    op.drop_constraint("fk_human_decisions_user_id_users", "human_decisions", type_="foreignkey")
    op.drop_index("ix_human_decisions_user_id", table_name="human_decisions")
    op.drop_column("human_decisions", "user_id")
    op.drop_index("ix_users_email", table_name="users")
    op.drop_index("ix_users_google_sub", table_name="users")
    op.drop_table("users")
