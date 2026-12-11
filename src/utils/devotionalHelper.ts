/**
 * Utility helpers for Devotionals, Timezones and Duplicate Prevention
 * Oficial Timezone: America/Sao_Paulo (Horário Padrão de Brasília, UTC-3)
 */

export const BRASILIA_TIMEZONE = 'America/Sao_Paulo';

/**
 * Returns the current date in YYYY-MM-DD string according to Brasilia timezone (UTC-3)
 */
export function getBrasiliaDate(dateObj: Date = new Date()): string {
  try {
    const formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone: BRASILIA_TIMEZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    return formatter.format(dateObj);
  } catch {
    // Safe fallback if Intl timezone is not available
    const offsetMs = 3 * 60 * 60 * 1000;
    const brDate = new Date(dateObj.getTime() - offsetMs);
    return brDate.toISOString().split('T')[0];
  }
}

/**
 * Generates the deterministic document ID for automatic AI devotionals
 * to prevent race conditions and duplicate publication for the same date.
 */
export function getDeterministicAiDevotionalId(dateStr: string): string {
  return `daily_ai_${dateStr}`;
}

/**
 * Checks if a devotional list already contains an automatic devotional for the given date
 */
export function hasDailyAiDevotional(
  devotionals: Array<{ id?: string; date: string; isAiGenerated?: boolean }>,
  targetDate: string
): boolean {
  const deterministicId = getDeterministicAiDevotionalId(targetDate);
  return devotionals.some(
    (d) =>
      d.id === deterministicId ||
      (d.date === targetDate && d.isAiGenerated === true)
  );
}

/**
 * Builds the prompt for Gemini API with strict theological and ministerial context
 */
export function buildDevotionalPrompt(targetDate: string): string {
  return `
Você é o assistente pastoral e de edificação espiritual do sistema "MAVN Music Connect" (Ministério de Música e Louvor).
Gere uma mensagem devocional bíblica, profunda e inspiradora, voltada para músicos, cantores, técnicos de som e voluntários que servem a Deus através da música e das artes na igreja.

CONTEXTO TEMPORAL E FUSO HORÁRIO:
- Fuso Horário Oficial: America/Sao_Paulo (Horário Padrão de Brasília, UTC-3).
- Data de Referência do Devocional: ${targetDate}.

ESTRUTURA OBRIGATÓRIA DO DEVOCIONAL:
1. Título inspirador, sucinto e chamativo (máximo 60 caracteres).
2. Referência bíblica clara (ex: Salmos 100:1-3, Colossenses 3:16, 1 Crônicas 25:1, João 4:23-24).
3. Texto do devocional estruturado em 2 a 3 parágrafos breves:
   - Parágrafo 1: Princípio bíblico e contexto do versículo.
   - Parágrafo 2: Aplicação prática para o coração do ministro de louvor (humildade, consagração, excelência, serviço em equipe e dependência do Espírito Santo).
   - Parágrafo 3: Uma breve oração final para o músico orar antes do ensaio ou culto.

Retorne EXCLUSIVAMENTE um objeto JSON válido no seguinte formato:
{
  "title": "Título do Devocional",
  "bibleRef": "Livro Capítulo:Versículos",
  "content": "Texto completo com parágrafos separados por duas quebras de linha (\\n\\n)",
  "authorName": "Devocional Diário (Gemini IA)",
  "date": "${targetDate}",
  "timezone": "America/Sao_Paulo (UTC-3)"
}
`;
}
