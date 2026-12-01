import Link from "next/link";
import DiscordLink from "@/components/DiscordLink";
import { discordLoginUrl } from "@/lib/auth";

// Целая страница-сообщение вместо контента: не найдено, ошибка, нужен вход, нет доступа
function PageMessage({ eyebrow, title, text, children }) {
  return (
    <section className="page-message">
      <Link className="back-link" href="/">
        ← Все турниры
      </Link>
      <div className="empty-state">
        {eyebrow && (
          <p className={eyebrow === "404" ? "page-message-code" : "eyebrow page-message-eyebrow"}>
            {eyebrow}
          </p>
        )}
        <h1 className="empty-title">{title}</h1>
        <p>{text}</p>
        <div className="empty-state-actions">{children}</div>
      </div>
    </section>
  );
}

// «Турнир не найден», «Матч не найден», «Команда не найдена», «Игрок не найден»
export function NotFound({ title }) {
  return (
    <PageMessage eyebrow="404" title={title} text="Возможно, его удалили или в ссылке опечатка.">
      <Link className="button" href="/">
        Все турниры
      </Link>
      <DiscordLink className="button button-secondary">Спросить в Discord</DiscordLink>
    </PageMessage>
  );
}

// «Не удалось загрузить турнир» с кнопкой повтора
export function LoadError({ title, onRetry }) {
  return (
    <PageMessage title={title} text="Сервер не ответил. Проверьте интернет и попробуйте ещё раз.">
      <button type="button" className="button" onClick={onRetry}>
        Повторить
      </button>
      <Link className="button button-secondary" href="/">
        Все турниры
      </Link>
    </PageMessage>
  );
}

// «Войдите, чтобы подать заявку», «…чтобы создать турнир», «…чтобы управлять турниром»
export function LoginRequired({
  title,
  onLogin,
  eyebrow,
  text = "Нужен только аккаунт Discord — отдельный пароль не понадобится.",
}) {
  return (
    <PageMessage eyebrow={eyebrow} title={title} text={text}>
      <a className="button" href={discordLoginUrl} onClick={onLogin}>
        Войти через Discord
      </a>
    </PageMessage>
  );
}

// Чужая панель организатора
export function Forbidden({ tournamentId }) {
  return (
    <PageMessage
      title="Это панель организатора"
      text="Управлять турниром может только тот, кто его создал. Посмотреть сетку можно на странице турнира."
    >
      <Link className="button" href={`/tournaments/${tournamentId}`}>
        Вернуться к турниру
      </Link>
    </PageMessage>
  );
}
