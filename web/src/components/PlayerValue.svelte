<script lang="ts">
  import { app, t, type Row } from "../lib/app.svelte";
  import { money } from "../lib/format";
  import ValueChart from "./ValueChart.svelte";
  import ValueHeader from "./ValueHeader.svelte";

  // Onglet « Valeur » (bêta) d'un joueur : la valeur estimée à la fin de chaque saison depuis 2000-01, en courbe par club (comme FotMob) puis en tableau.
  // `stats` : ses lignes de statistiques de club, pour savoir dans quel club chaque valeur a été atteinte (celui où il a le plus joué cette saison-là).
  let { rows, stats }: { rows: Row[]; stats: Row[] } = $props();
  const num = (v: number, d = 0) => v.toLocaleString(app.lang, { maximumFractionDigits: d });
  const fmtDate = (d: Date) => d.toLocaleDateString(app.lang, { day: "numeric", month: "short", year: "numeric" });
  const clubOf = $derived.by(() => {
    const by = new Map<string, Row>();
    for (const r of stats) {
      const cur = by.get(r.season as string);
      if (!cur || Number(r.apps ?? 0) > Number(cur.apps ?? 0)) by.set(r.season as string, r);
    }
    return by;
  });
  /** Matchs et buts de la saison elle-même (toutes compétitions) : la colonne `apps_recent` du modèle est une fenêtre glissante sur plusieurs saisons, pas ce que le joueur a fait cette saison-là. */
  const played = $derived.by(() => {
    const by = new Map<string, { apps: number; goals: number }>();
    for (const r of stats) {
      const e = by.get(r.season as string) ?? { apps: 0, goals: 0 };
      e.apps += Number(r.apps ?? 0); e.goals += Number(r.goals ?? 0);
      by.set(r.season as string, e);
    }
    return by;
  });
  /** Un point par saison : la valeur à la fin de la saison (30 juin), ou aujourd'hui pour la saison en cours. */
  const points = $derived(rows.map((r) => {
    const end = new Date(parseInt(String(r.season).slice(0, 4), 10) + 1, 5, 30), now = new Date();
    return { season: r.season as string, date: end > now ? now : end, value: Number(r.value_eur), club: clubOf.get(r.season as string) ?? null };
  }));
  const best = $derived(points.reduce<(typeof points)[number] | null>((b, p) => (!b || p.value > b.value ? p : b), null));
  const last = $derived(points[points.length - 1] ?? null);
</script>

<section class="card mt-4 p-4 sm:p-5">
  <ValueHeader title={t("valTitle")} />
  <div class="mt-4 flex flex-wrap items-baseline gap-x-6 gap-y-1">
    {#if last}<p class="text-lg"><span class="text-muted">{t("valTitle")} :</span> <b class="display text-2xl font-extrabold tabular-nums">{money(last.value, app.lang)}</b></p>{/if}
    {#if best}<p class="text-sm text-muted">{t("valPeakWord")} : <b class="text-fg">{money(best.value, app.lang)}</b> ({fmtDate(best.date)})</p>{/if}
  </div>
  {#if points.length > 1}<div class="mt-3"><ValueChart {points} /></div>{/if}
  <div class="mt-4 overflow-x-auto">
    <table class="w-full text-sm tabular-nums">
      <thead><tr class="text-left text-xs text-muted">
        <th class="py-1 pr-3 font-medium">{t("valSeason")}</th><th class="px-3 py-1 text-right font-medium">{t("valValue")}</th><th class="px-3 py-1 text-right font-medium">{t("valIndex")}</th>
        <th class="px-3 py-1 text-right font-medium">{t("valAge")}</th><th class="px-3 py-1 text-right font-medium">{t("valApps")}</th><th class="py-1 pl-3 text-right font-medium">{t("valGoals")}</th>
      </tr></thead>
      <tbody>
        {#each [...rows].reverse() as r (r.season)}
          <tr class="border-t border-line">
            <td class="py-1.5 pr-3">{r.season}</td><td class="px-3 py-1.5 text-right font-bold">{money(Number(r.value_eur), app.lang)}</td><td class="px-3 py-1.5 text-right">{r.value_index}</td>
            <td class="px-3 py-1.5 text-right">{r.age != null ? num(Number(r.age)) : ""}</td><td class="px-3 py-1.5 text-right">{played.get(r.season as string)?.apps ?? "–"}</td><td class="py-1.5 pl-3 text-right">{played.get(r.season as string)?.goals ?? "–"}</td>
          </tr>
        {/each}
      </tbody>
    </table>
  </div>
</section>
