<script lang="ts">
  import { app, startYear, t, type Row } from "../lib/app.svelte";
  import { q } from "../lib/db";
  import { resource } from "../lib/resource.svelte";
  import { money } from "../lib/format";
  import Spinner from "./Spinner.svelte";
  import ValueChart from "./ValueChart.svelte";
  import ValueHeader from "./ValueHeader.svelte";

  // Valeur estimée de l'effectif saison par saison (somme des valeurs estimées de ses joueurs), tracée comme la valeur d'un joueur. En haut de l'onglet Statistiques.
  let { club, logo, colors, season }: { club: string; logo: string | null; colors: string | null; season: string } = $props();
  const MIN = 8;                                                // un effectif compte avec au moins 8 joueurs évalués

  const res = resource(async () => {
    const c = club;
    if (!app.has.player_value) return [] as Row[];
    return q(`SELECT s.season, COALESCE(s.player_qid, 'name:' || s.player) AS key, v.value_eur
      FROM squad s LEFT JOIN player_value v ON v.season = replace(s.season, '/', '–') AND COALESCE(v.player_qid, 'name:' || v.player) = COALESCE(s.player_qid, 'name:' || s.player)
      WHERE s.club = ?`, [c]);
  });

  const clubRow = $derived({ club, club_logo: logo, club_colors: colors } as Row);
  const points = $derived.by(() => {
    const by = new Map<string, Row[]>();
    for (const r of res.data ?? []) by.set(r.season as string, [...(by.get(r.season as string) ?? []), r]);
    const now = new Date();
    return [...by]
      .map(([s, rows]) => {
        const rated = rows.filter((r) => r.value_eur != null);
        const end = new Date(startYear(s) + 1, 5, 30);
        return { season: s, date: end > now ? now : end, value: rated.reduce((a, r) => a + Number(r.value_eur), 0), club: clubRow, ok: rated.length >= MIN };
      })
      .filter((p) => p.ok)
      .sort((a, b) => startYear(a.season) - startYear(b.season));
  });
  const current = $derived(points.find((p) => p.season === season) ?? points[points.length - 1] ?? null);
  const best = $derived(points.reduce<(typeof points)[number] | null>((b, p) => (!b || p.value > b.value ? p : b), null));
</script>

{#if res.loading && !res.data}
  <section class="card p-4 sm:p-5"><Spinner /></section>
{:else if points.length > 1}
  <section class="card p-4 sm:p-5">
    <ValueHeader title={t("valClubTitle")} />
    <p class="mt-2 text-xs text-muted">{t("valClubDef")}</p>
    <div class="mt-4 flex flex-wrap items-baseline gap-x-6 gap-y-1">
      {#if current}<p class="text-lg"><span class="text-muted">{current.season} :</span> <b class="display text-2xl font-extrabold tabular-nums">{money(current.value, app.lang)}</b></p>{/if}
      {#if best}<p class="text-sm text-muted">{t("valPeakWord")} : <b class="text-fg">{money(best.value, app.lang)}</b> ({best.season})</p>{/if}
    </div>
    <div class="mt-3"><ValueChart {points} /></div>
  </section>
{/if}
