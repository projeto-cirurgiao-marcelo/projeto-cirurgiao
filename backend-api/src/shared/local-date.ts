const FALLBACK_TZ = 'America/Sao_Paulo';

/** Data ("YYYY-MM-DD") no fuso do aluno. Fuso inválido cai em Brasília. */
export function localDate(tz: string, at: Date = new Date()): string {
  const fmt = (timeZone: string) =>
    new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(at);
  try {
    return fmt(tz);
  } catch {
    return fmt(FALLBACK_TZ);
  }
}

/** Véspera de `localDate(tz, at)`. */
export function localYesterday(tz: string, at: Date = new Date()): string {
  return localDate(tz, new Date(at.getTime() - 24 * 60 * 60 * 1000));
}
