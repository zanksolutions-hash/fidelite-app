/**
 * Les fonctions SQL publiques (public_program, card_by_token) renvoient le type de la base
 * (« stamps », « points ») ; les pages utilisent STAMPS et POINTS. Null sans commerce ni carte configurée.
 */
export function withProgramType<T extends { program: { type: string } | null }>(data: T | null | undefined): T | null {
  if (!data?.program) return null;
  return { ...data, program: { ...data.program, type: data.program.type === "points" ? "POINTS" : "STAMPS" } } as T;
}
