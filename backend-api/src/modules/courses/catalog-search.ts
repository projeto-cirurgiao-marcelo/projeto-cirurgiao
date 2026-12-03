/**
 * Casamento de texto da busca do catálogo: sem acento, sem maiúsculas e
 * tolerante a erro de digitação ("castarcao" acha "Castração").
 *
 * ponytail: roda em memória sobre os títulos (~1,6 mil linhas em dez/2026).
 * Se o catálogo passar de dezenas de milhares de aulas, trocar por
 * pg_trgm + unaccent no Postgres (exige habilitar as extensões como
 * `postgres` no Cloud SQL; o usuário da aplicação não pode criá-las).
 */

/** Minúsculas, sem acento, só letras e dígitos separados por um espaço. */
export function normalizeSearch(text: string | null | undefined): string {
  return (text ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Distância de edição contando troca de letras vizinhas como 1 (OSA). */
function editDistance(a: string, b: string): number {
  const rows = a.length + 1;
  const cols = b.length + 1;
  const d: number[][] = Array.from({ length: rows }, (_, i) => {
    const row = new Array<number>(cols).fill(0);
    row[0] = i;
    return row;
  });
  for (let j = 0; j < cols; j++) d[0][j] = j;
  for (let i = 1; i < rows; i++) {
    for (let j = 1; j < cols; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      }
    }
  }
  return d[a.length][b.length];
}

/** Erros tolerados por tamanho do termo: curto demais não aceita erro. */
function allowedErrors(length: number): number {
  if (length <= 3) return 0;
  if (length <= 5) return 1;
  return 2;
}

/** 1 = termo contido; (0,1) = parecido com alguma palavra; 0 = não casa. */
function tokenScore(token: string, text: string, words: string[]): number {
  if (text.includes(token)) return 1;
  const max = allowedErrors(token.length);
  if (max === 0) return 0;
  let best = 0;
  for (const word of words) {
    // Erro na primeira letra é raro e casar sem ela traz ruído ("gato" ~ "pato").
    if (word[0] !== token[0] || word.length < token.length - max) continue;
    // Compara também com o começo da palavra: o aluno ainda está digitando.
    const distance = Math.min(
      editDistance(token, word),
      editDistance(token, word.slice(0, token.length)),
    );
    if (distance <= max) best = Math.max(best, 1 - distance / token.length);
  }
  return best;
}

/**
 * Pontua um título já normalizado contra a busca já normalizada.
 * 4 = frase inteira contida; 3 = todas as palavras contidas;
 * [2,3) = todas casam, alguma só por semelhança;
 * (1,2) = só parte das palavras casa; 0 = não casa.
 */
export function scoreTitle(query: string, title: string): number {
  if (!query || !title) return 0;
  if (title.includes(query)) return 4;
  const tokens = query.split(' ').filter((t) => t.length >= 2);
  if (tokens.length === 0) return 0;
  const words = title.split(' ');
  let sum = 0;
  let matched = 0;
  let strong = false;
  for (const token of tokens) {
    const s = tokenScore(token, title, words);
    if (s === 0) continue;
    sum += s;
    matched++;
    // Palavra curta ("de", "em") sozinha não sustenta um resultado parcial.
    if (token.length >= 4) strong = true;
  }
  if (matched === tokens.length) return sum === matched ? 3 : 2 + sum / matched;
  return strong ? 1 + (0.9 * sum) / tokens.length : 0;
}

/**
 * Corta os níveis mais fracos quando há um mais forte: com título exato não
 * se mostra título parecido; com todas as palavras casando não se mostra
 * casamento parcial. Descrição (1) e transcrição (<1) sempre ficam.
 */
export function minTitleScore(scores: number[]): number {
  if (scores.some((s) => s >= 3)) return 3;
  if (scores.some((s) => s >= 2)) return 2;
  return 0;
}

/** Texto longo (descrição): só contém/não contém, sem tolerância a erro. */
export function containsAllTokens(query: string, text: string): boolean {
  if (!query || !text) return false;
  const tokens = query.split(' ').filter((t) => t.length >= 2);
  return tokens.length > 0 && tokens.every((t) => text.includes(t));
}
