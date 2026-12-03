export function partnershipScope(userId: string, role: string) {
  const participants = `user_a_id.eq.${userId},user_b_id.eq.${userId}`;
  return role === "admin" ? `${participants},workspace_private.eq.false` : participants;
}

export function canAccessPartnership(
  pair: { user_a_id: string; user_b_id: string; workspace_private?: boolean },
  userId: string,
  role: string,
) {
  return [pair.user_a_id, pair.user_b_id].includes(userId) ||
    (role === "admin" && pair.workspace_private === false);
}
