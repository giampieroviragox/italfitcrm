/** A titled part of a program text, shown to students as a dropdown. */
export interface ProgramSection {
  title: string;
  text: string;
}

/**
 * A title line: short and in capitals ("METODI UTILIZZATI", "NOTA CERVICALE:",
 * "ZONE DI CORSA (dal 2 km TT)"). Lines like "Distribuzione consigliata:"
 * stay inside their section.
 */
function sectionTitle(line: string) {
  const t = line.trim().replace(/:$/, "").trim();
  if (t.length < 3 || t.length > 70) return undefined;
  const letters = t.replace(/\([^)]*\)/g, "").replace(/[^\p{L}]/gu, "");
  return letters.length >= 3 && letters === letters.toUpperCase()
    ? t
    : undefined;
}

/**
 * Splits a program text (indications, block intro) into sections at its title
 * lines; text before the first title goes under `fallback`.
 */
export function programSections(
  text: string | undefined,
  fallback: string,
): ProgramSection[] {
  if (!text?.trim()) return [];
  const sections: ProgramSection[] = [];
  let title = fallback;
  let lines: string[] = [];
  const flush = () => {
    const body = lines.join("\n").trim();
    if (body) sections.push({ title, text: body });
  };
  for (const line of text.split("\n")) {
    const heading = sectionTitle(line);
    if (heading) {
      flush();
      title = heading;
      lines = [];
    } else lines.push(line);
  }
  flush();
  return sections;
}
