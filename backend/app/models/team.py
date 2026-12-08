from datetime import datetime

from sqlalchemy import ForeignKey, Index, String, func
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base


class Team(Base):
    __tablename__ = "teams"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(64))
    # без ondelete: пользователя-капитана удалить нельзя, пока у команды нет другого капитана
    captain_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    created_at: Mapped[datetime] = mapped_column(server_default=func.now())


# Название команды уникально без учёта регистра: «Фан клуб» и «фан клуб» — одна команда.
# Индекс по выражению защищает и от одновременных запросов, которые проверка в коде не ловит.
Index("uq_teams_name_lower", func.lower(Team.name), unique=True)
