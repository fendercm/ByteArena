"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useAuth } from "@/components/AuthProvider";
import { LoginRequired } from "@/components/PageMessage";

// «Моя команда» из шапки: с командой — сразу на её страницу, без команды — объясняем,
// как она появляется (команда создаётся при заявке на турнир, капитан — тот, кто подал)
export default function MyTeamPage() {
  const { user, loading } = useAuth();
  const router = useRouter();
  const teamId = user?.team?.id;

  useEffect(() => {
    if (teamId) router.replace(`/teams/${teamId}`);
  }, [teamId, router]);

  if (loading || teamId) return <p role="status">Открываем команду…</p>;
  if (!user) return <LoginRequired title="Войдите, чтобы увидеть свою команду" />;

  return (
    <section className="page-message">
      <Link className="back-link" href="/">
        ← Все турниры
      </Link>
      <div className="empty-state">
        <p className="eyebrow page-message-eyebrow">Моя команда</p>
        <h1 className="empty-title">У вас пока нет команды</h1>
        <p>
          Команда создаётся, когда вы подаёте заявку на турнир: выберите турнир, соберите состав —
          капитаном станете вы. Если вас добавил в состав другой капитан, команда появится здесь
          автоматически.
        </p>
        <div className="empty-state-actions">
          <Link className="button" href="/">
            Выбрать турнир
          </Link>
          <Link className="button button-secondary" href={`/users/${user.id}`}>
            Мой профиль
          </Link>
        </div>
      </div>
    </section>
  );
}
