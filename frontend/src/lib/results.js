import { inRound } from "@/lib/bracket";

// Итог турнира для профилей команды и игрока. result, eliminated_round и total_rounds
// отдаёт бэкенд. { kind: "champion" | "finalist" | "eliminated" | "playing" | null, text }
export function resultText({ result, eliminated_round: round, total_rounds: total }) {
  if (result === "champion") return { kind: "champion", text: "Чемпион" };
  if (result === "eliminated") {
    if (round && total && round >= total) return { kind: "finalist", text: "Финалист" };
    if (round && total) return { kind: "eliminated", text: `Выбыли ${inRound(round, total)}` };
    return { kind: "eliminated", text: round ? `Выбыли в раунде ${round}` : "Выбыли" };
  }
  if (result === "running") return { kind: "playing", text: "В игре" };
  return { kind: null, text: null };
}
