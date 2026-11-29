// Итог турнира для профилей команды и игрока. result и eliminated_round отдаёт бэкенд.
// { kind: "champion" | "eliminated" | "playing" | null, text }
export function resultText({ result, eliminated_round: round }) {
  if (result === "champion") return { kind: "champion", text: "Чемпион" };
  if (result === "eliminated")
    return { kind: "eliminated", text: round ? `Выбыли в раунде ${round}` : "Выбыли" };
  if (result === "running") return { kind: "playing", text: "В игре" };
  return { kind: null, text: null };
}
