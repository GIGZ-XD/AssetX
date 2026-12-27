"""multi_business_isolation

Revision ID: 38661f4dede8
Revises: 99955d6356b1
Create Date: 2026-12-27 14:08:12.000000

"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa

revision: str = '38661f4dede8'
down_revision: Union[str, None] = '99955d6356b1'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'business_memberships',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('user_id', sa.Integer(), nullable=False),
        sa.Column('business_id', sa.Integer(), nullable=False),
        sa.Column('role', sa.String(length=32), nullable=False, server_default='owner'),
        sa.Column('is_default', sa.Boolean(), nullable=False, server_default=sa.text('0')),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.text('CURRENT_TIMESTAMP')),
        sa.ForeignKeyConstraint(['business_id'], ['businesses.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('user_id', 'business_id', name='uq_user_business'),
    )
    op.create_index('ix_business_memberships_id', 'business_memberships', ['id'], unique=False)
    op.create_index('ix_business_memberships_user_id', 'business_memberships', ['user_id'], unique=False)
    op.create_index('ix_business_memberships_business_id', 'business_memberships', ['business_id'], unique=False)

    with op.batch_alter_table('businesses', schema=None) as batch_op:
        batch_op.add_column(sa.Column('business_type', sa.String(length=100), nullable=False, server_default='Retail'))
        batch_op.add_column(sa.Column('owner_id', sa.Integer(), nullable=True))
        batch_op.add_column(sa.Column('city', sa.String(length=120), nullable=True))
        batch_op.add_column(sa.Column('description', sa.Text(), nullable=True))
        batch_op.add_column(sa.Column('timezone', sa.String(length=64), nullable=False, server_default='UTC'))
        batch_op.add_column(sa.Column('operating_hours', sa.String(length=255), nullable=True))
        batch_op.add_column(sa.Column('restocking_preferences', sa.Text(), nullable=True))
        batch_op.add_column(sa.Column('ai_instructions', sa.Text(), nullable=True))

    tables_with_biz = [
        'app_settings',
        'categories',
        'suppliers',
        'products',
        'customers',
        'inventory_movements',
        'sales',
        'purchases',
        'returns',
        'model_metadata',
        'import_history',
    ]
    for tbl in tables_with_biz:
        with op.batch_alter_table(tbl, schema=None) as batch_op:
            batch_op.add_column(sa.Column('business_id', sa.Integer(), nullable=False, server_default='1'))
            batch_op.create_index(f'ix_{tbl}_business_id', ['business_id'], unique=False)

    # Backfill owner memberships for existing users -> business 1
    op.execute(
        """
        INSERT OR IGNORE INTO business_memberships (user_id, business_id, role, is_default)
        SELECT u.id, b.id, 'owner', 1
        FROM users u
        CROSS JOIN (SELECT id FROM businesses ORDER BY id ASC LIMIT 1) b
        """
    )


def downgrade() -> None:
    op.drop_table('business_memberships')
