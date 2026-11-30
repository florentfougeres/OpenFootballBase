// Données d'entraîneur d'une personne (même QID que sa fiche de joueur) : mandats Wikidata et carrière d'infobox.
import { app } from "./app.svelte";
import { q } from "./db";

export async function coachData(qid: string) {
  if (!app.has.coach) return null;
  const tenures = await q(`SELECT *, CAST(start_date AS VARCHAR) AS s, CAST(end_date AS VARCHAR) AS e FROM coach WHERE coach_qid = ? ORDER BY start_date DESC`, [qid]);
  if (!tenures.length) return null;
  const infobox = app.has.coach_career ? await q(`SELECT c.seq, c.years_raw, c.start_year, c.end_year, c.team_name, c.team_link, c.assistant, w.logo_url AS team_logo, w.colors_hex AS team_colors
      FROM coach_career c LEFT JOIN club w ON w.wikipedia_title = c.team_link WHERE c.coach_qid = ? ORDER BY c.seq`, [qid]) : [];
  return { tenures, infobox };
}

/** Poste d'entraîneur principal en cours : la ligne d'infobox sans année de fin (la plus récente) ; sans infobox, le mandat sans date de fin. */
export function currentJob(d: { tenures: any[]; infobox: any[] }): { team: string; link: string | null } | null {
  if (d.infobox.length) {
    const open = d.infobox.filter((r) => r.end_year == null && !r.assistant && /[–-]\s*$/.test(String(r.years_raw ?? "")));
    const last = open.sort((a, b) => (b.start_year ?? 0) - (a.start_year ?? 0))[0];
    return last ? { team: String(last.team_name), link: (last.team_link as string | null) ?? null } : null;
  }
  const t = d.tenures.find((r) => !r.e);
  return t ? { team: String(t.club), link: String(t.club) } : null;
}
