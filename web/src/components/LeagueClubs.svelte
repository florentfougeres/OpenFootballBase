<script lang="ts">
  import { app, enc, href, seasonSlug, t, type Row } from "../lib/app.svelte";
  import { q } from "../lib/db";
  import { resource } from "../lib/resource.svelte";
  import { clubName, money, seasonAge } from "../lib/format";
  import Logo from "./Logo.svelte";
  import Spinner from "./Spinner.svelte";
  import ValueHeader from "./ValueHeader.svelte";

  // Les clubs d'un championnat pour une saison, en tableau : effectif, âge moyen, joueurs étrangers, valeur moyenne et valeur totale (estimées, bêta).
  // `clubs` : les participants (clé du club et son identité) ; `home` : drapeau du pays du championnat (vide pour une coupe continentale : pas de « étrangers »).
  let { code, season, clubs, home }: { code: string; season: string; clubs: Row[]; home: string | null } = $props();
  const num = (v: number, d = 0) => v.toLocaleString(app.lang, { maximumFractionDigits: d, minimumFractionDigits: d });

  const data = resource(async () => {
    const s = season, c = code;
    const players = await q(`SELECT s.club, COALESCE(s.player_qid, 'name:' || s.player) AS key, s.nat_flag, ${app.has.birth ? "b.birth_date, b.precision" : "NULL AS birth_date, NULL AS precision"}
        FROM squad s ${app.has.birth ? "LEFT JOIN birth b ON b.player_qid = s.player_qid" : ""}
        WHERE s.season = ? AND COALESCE(s.stint, '') NOT IN ('loan_out', 'left_mid')
          AND s.club IN (SELECT club FROM competition_club WHERE competition = ? AND season = ?)`, [s, c, s]);
    const vals = new Map<string, number>();
    if (app.has.player_value) for (const r of await q(`SELECT COALESCE(player_qid, 'name:' || player) AS key, value_eur FROM player_value WHERE season = ?`, [s.replace("/", "–")])) vals.set(r.key as string, Number(r.value_eur));
    return { players, vals };
  });

  type Line = { club: Row; n: number; age: number | null; foreign: number | null; avg: number | null; total: number | null };
  const lines = $derived.by((): Line[] => {
    const by = new Map<string, Row[]>();
    for (const p of data.data?.players ?? []) by.set(p.club as string, [...(by.get(p.club as string) ?? []), p]);
    return clubs.map((c) => {
      const ps = by.get(c.club as string) ?? [];
      const ages = ps.map((p) => seasonAge(p.birth_date, p.precision, season)).filter((a): a is number => a != null);
      const known = ps.filter((p) => p.nat_flag);
      const vs = ps.map((p) => data.data?.vals.get(p.key as string)).filter((v): v is number => v != null);
      const total = vs.length >= 8 ? vs.reduce((a, b) => a + b, 0) : null;
      return { club: c, n: ps.length, age: ages.length ? ages.reduce((a, b) => a + b, 0) / ages.length : null,
        foreign: home && known.length ? known.filter((p) => p.nat_flag !== home).length : null, avg: total != null ? total / ps.length : null, total };
    });
  });

  type Col = "club" | "n" | "age" | "foreign" | "avg" | "total";
  let sortBy = $state<Col>("total");
  let dir = $state(-1);
  const sortTo = (c: Col) => { if (sortBy === c) dir = -dir; else { sortBy = c; dir = c === "club" ? 1 : -1; } };
  const sorted = $derived([...lines].sort((a, b) => {
    const k = (l: Line): number | string => sortBy === "club" ? clubName(l.club.c) : Number((l as any)[sortBy] ?? -1);
    const x = k(a), y = k(b);
    const c = typeof x === "string" ? x.localeCompare(String(y), app.lang) : (x as number) - (y as number);
    return dir * c || clubName(a.club.c).localeCompare(clubName(b.club.c), app.lang);
  }));
  const hasValue = $derived(app.has.player_value && lines.some((l) => l.total != null));
  const sum = (f: (l: Line) => number | null) => lines.reduce((a, l) => a + (f(l) ?? 0), 0);
  const avgAge = $derived.by(() => { const w = lines.filter((l) => l.age != null && l.n); return w.length ? w.reduce((a, l) => a + l.age! * l.n, 0) / w.reduce((a, l) => a + l.n, 0) : null; });
  const cols: [Col, string, string][] = $derived([["club", t("compClubs"), "text-left"], ["n", t("lgSquad"), "text-right"], ["age", t("valAge"), "text-right"],
    ...(home ? [["foreign", t("lgForeign"), "text-right max-sm:hidden"] as [Col, string, string]] : []),
    ...(hasValue ? [["avg", t("lgAvgValue"), "text-right max-sm:hidden"] as [Col, string, string], ["total", t("lgTotalValue"), "text-right"] as [Col, string, string]] : [])]);
</script>

<section class="card mt-4 p-4 sm:p-5">
  {#if hasValue}<ValueHeader title={t("lgTableTitle")} />{:else}<h2 class="text-xl font-bold">{t("lgTableTitle")}</h2>{/if}
  {#if data.loading && !data.data}
    <Spinner />
  {:else}
    <div class="mt-3 overflow-x-auto">
      <table class="w-full text-sm">
        <thead>
          <tr class="border-b border-line text-xs text-muted">
            {#each cols as [c, label, cls]}
              <th class="px-2 py-2 font-semibold {cls}" aria-sort={sortBy === c ? (dir > 0 ? "ascending" : "descending") : "none"}>
                <button type="button" class="inline-flex items-center gap-1 font-semibold hover:text-fg {sortBy === c ? 'text-fg' : ''}" onclick={() => sortTo(c)}>{label}{#if sortBy === c}<span aria-hidden="true">{dir > 0 ? "↑" : "↓"}</span>{/if}</button>
              </th>
            {/each}
          </tr>
        </thead>
        <tbody class="divide-y divide-line/60">
          {#each sorted as l (l.club.club)}
            <tr class="hover:bg-surface-2">
              <td class="px-2 py-1.5"><a class="flex items-center gap-2.5 font-semibold no-underline hover:text-accent" href={href("club", enc(l.club.club as string), seasonSlug(season))}><Logo club={l.club.c} size={26} /><span class="truncate">{clubName(l.club.c)}</span></a></td>
              <td class="px-2 py-1.5 text-right tabular-nums">{l.n || ""}</td>
              <td class="px-2 py-1.5 text-right tabular-nums">{l.age != null ? num(l.age, 1) : ""}</td>
              {#if home}<td class="px-2 py-1.5 text-right tabular-nums max-sm:hidden">{l.foreign ?? ""}</td>{/if}
              {#if hasValue}
                <td class="px-2 py-1.5 text-right tabular-nums max-sm:hidden">{l.avg != null ? money(l.avg, app.lang) : ""}</td>
                <td class="px-2 py-1.5 text-right font-bold tabular-nums">{l.total != null ? money(l.total, app.lang) : ""}</td>
              {/if}
            </tr>
          {/each}
        </tbody>
        <tfoot>
          <tr class="border-t border-line text-xs font-semibold text-muted">
            <td class="px-2 py-2">{lines.length} {t("compClubs").toLowerCase()}</td>
            <td class="px-2 py-2 text-right tabular-nums">{num(sum((l) => l.n))}</td>
            <td class="px-2 py-2 text-right tabular-nums">{avgAge != null ? num(avgAge, 1) : ""}</td>
            {#if home}<td class="px-2 py-2 text-right tabular-nums max-sm:hidden">{num(sum((l) => l.foreign))}</td>{/if}
            {#if hasValue}
              <td class="px-2 py-2 text-right tabular-nums max-sm:hidden">{money(sum((l) => l.total) / Math.max(1, lines.filter((l) => l.total != null).reduce((a, l) => a + l.n, 0)), app.lang)}</td>
              <td class="px-2 py-2 text-right tabular-nums">{money(sum((l) => l.total), app.lang)}</td>
            {/if}
          </tr>
        </tfoot>
      </table>
    </div>
  {/if}
</section>
