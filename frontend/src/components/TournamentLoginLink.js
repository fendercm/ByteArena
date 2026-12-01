"use client";

import { discordLoginUrl } from "@/lib/auth";

export const loginReturnKey = "bytearena:return-to-create";

// После входа Discord возвращает на главную; эта метка вернёт человека к форме создания турнира
export function rememberCreateReturn() {
  try {
    sessionStorage.setItem(loginReturnKey, String(Date.now() + 10 * 60 * 1000));
  } catch {
    // После входа можно вернуться через пункт «Организатор» в шапке.
  }
}

export default function TournamentLoginLink() {
  return (
    <a className="button" href={discordLoginUrl} onClick={rememberCreateReturn}>
      Войти через Discord
    </a>
  );
}
