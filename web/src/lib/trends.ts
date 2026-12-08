// Ce que les statistiques d'un championnat et d'un club ont en commun : l'âge, les saisons en abscisse, l'échelle d'une courbe.
import { startYear, t } from "./app.svelte";

/** Âge en années révolues au 1er août de la saison (`s` = table squad, `b` = table birth ; date de naissance complète seulement). */
export const AGE_SQL = `date_sub('year', CAST(b.birth_date AS DATE), make_date(CAST(substr(s.season, 1, 4) AS INTEGER), 8, 1))`;

export const AGE_TICKS = ["≤20", "21-23", "24-26", "27-29", "30-32", "33+"];
export const ageSlot = (age: number) => (age <= 20 ? 0 : age >= 33 ? 5 : Math.floor((age - 21) / 3) + 1);
export const ageLabels = () => [t("trUnder"), ...["21-23", "24-26", "27-29", "30-32"].map((r) => `${r} ${t("trYears")}`), t("trOver")];

export const shortSeason = (s: string) => s.slice(2, 4);

/** Toutes les saisons de la première à la dernière : une saison manquante reste un trou sur l'axe. */
export function seasonSpan(seasons: string[]) {
  if (!seasons.length) return [];
  const first = startYear(seasons[0]), last = startYear(seasons[seasons.length - 1]);
  return Array.from({ length: last - first + 1 }, (_, i) => (seasons[0].includes("/") ? `${first + i}/${String(first + i + 1).slice(2)}` : String(first + i)));
}

export const bounds = (vs: number[], pad: number, step: number) => ({ lo: Math.max(0, Math.floor((Math.min(...vs) - pad) / step) * step), hi: Math.ceil((Math.max(...vs) + pad) / step) * step });

/** Une courbe : la valeur en tête est celle de la saison affichée, sinon la dernière connue. */
export function seasonLine(points: { season: string; v: number | null }[], season: string, pad: number, step: number) {
  const pts = points.filter((p): p is { season: string; v: number } => p.v != null);
  if (pts.length < 2) return null;
  const labels = seasonSpan(pts.map((p) => p.season)), by = new Map(pts.map((p) => [p.season, p.v]));
  return { labels, values: labels.map((s) => by.get(s) ?? null), ...bounds(pts.map((p) => p.v), pad, step), mark: labels.indexOf(season), head: pts.find((p) => p.season === season) ?? pts[pts.length - 1] };
}
