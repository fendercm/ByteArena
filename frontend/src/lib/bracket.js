export function emptySlotLabel(match, slotIndex, matches) {
  if (match.status === "finished" && match.winner_id != null) {
    return "Проход без игры";
  }

  const source = matches.find(
    (item) => item.next_match_id === match.id && item.position % 2 === (slotIndex === 0 ? 1 : 0),
  );
  if (source) return `Победитель матча ${source.round}.${source.position}`;
  if (match.round > 1) {
    return `Победитель матча ${match.round - 1}.${2 * match.position - 1 + slotIndex}`;
  }
  return "Участник не определён";
}

export function getChampion(tournament) {
  if (tournament.status !== "finished" || !tournament.matches.length) return null;
  const finalRound = Math.max(...tournament.matches.map((match) => match.round));
  const final = tournament.matches.find(
    (match) =>
      match.round === finalRound &&
      match.next_match_id == null &&
      match.status === "finished" &&
      match.winner_id != null,
  );
  if (!final) return null;
  return (
    tournament.teams.find((team) => team.id === final.winner_id) ?? {
      id: final.winner_id,
      name: `Команда #${final.winner_id}`,
    }
  );
}

// Название раунда по числу раундов до финала: «1/8 финала», «1/4 финала», «Полуфинал», «Финал».
// totalRounds — номер последнего раунда; сетка строится целиком при запуске, поэтому он известен.
export function roundName(round, totalRounds) {
  const toFinal = totalRounds - round;
  if (toFinal <= 0) return "Финал";
  if (toFinal === 1) return "Полуфинал";
  return `1/${2 ** toFinal} финала`;
}

// «в 1/4 финала», «в полуфинале», «в финале» — для подписей вида «Играют в полуфинале»
export function inRound(round, totalRounds) {
  const toFinal = totalRounds - round;
  if (toFinal <= 0) return "в финале";
  if (toFinal === 1) return "в полуфинале";
  return `в 1/${2 ** toFinal} финала`;
}

const lastRound = (matches) => Math.max(...matches.map((match) => match.round));
const hasTeam = (match, teamId) => match.team1_id === teamId || match.team2_id === teamId;

// Где команда в сетке: { kind, round, label } или null, если команды в сетке нет.
// kind: "champion" — выиграла финал, "finalist" — проиграла финал,
// "eliminated" — выбыла раньше, "playing" — ещё играет (round — её текущий раунд).
export function teamStatus(teamId, matches) {
  const own = matches.filter((match) => hasTeam(match, teamId));
  if (!own.length) return null;
  const total = lastRound(matches);

  const lost = own.find(
    (match) => match.status === "finished" && match.winner_id != null && match.winner_id !== teamId,
  );
  if (lost) {
    if (lost.round === total) return { kind: "finalist", round: lost.round, label: "Финалист" };
    return {
      kind: "eliminated",
      round: lost.round,
      label: `Выбыли ${inRound(lost.round, total)}`,
    };
  }

  const final = own.find((match) => match.round === total);
  if (final?.status === "finished" && final.winner_id === teamId) {
    return { kind: "champion", round: total, label: "Чемпион" };
  }

  // победитель сразу встаёт в следующий матч, поэтому текущий — самый ранний несыгранный
  const current = own
    .filter((match) => match.status !== "finished")
    .sort((a, b) => a.round - b.round)[0];
  if (!current) return null;
  return {
    kind: "playing",
    round: current.round,
    label: `Играют ${inRound(current.round, total)}`,
  };
}

// Текущая стадия турнира: { round, label } или null, пока сетки нет.
// Стадия — самый ранний раунд, где остались несыгранные матчи.
export function tournamentStage(tournament) {
  const { matches = [] } = tournament;
  if (!matches.length) return null;
  const total = lastRound(matches);
  if (tournament.status === "finished") return { round: total, label: "Турнир завершён" };
  const open = matches.filter((match) => match.status !== "finished");
  if (!open.length) return { round: total, label: "Турнир завершён" };
  const round = Math.min(...open.map((match) => match.round));
  return { round, label: roundName(round, total) };
}

// Следующий матч команды: { match, opponentId } или null, если играть больше нечего.
// teamId брать из заявки на этот турнир (api.getMyRegistration(...).team_id), а не из /me:
// у игрока может быть несколько команд. opponentId = null — соперник ещё не определён.
export function nextMatch(teamId, matches) {
  const match = matches
    .filter((item) => hasTeam(item, teamId) && item.status !== "finished")
    .sort((a, b) => a.round - b.round || a.position - b.position)[0];
  if (!match) return null;
  return { match, opponentId: match.team1_id === teamId ? match.team2_id : match.team1_id };
}
