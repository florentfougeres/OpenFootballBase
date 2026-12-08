<script lang="ts">
  import { app, countryOf, startYear, t } from "../lib/app.svelte";
  import { q } from "../lib/db";
  import { resource } from "../lib/resource.svelte";
  import { SIMPLE_LEAGUES, natLabel } from "../lib/format";
  import Chart from "./Chart.svelte";
  import Flag from "./Flag.svelte";
  import Spinner from "./Spinner.svelte";

  // Onglet Stats d'un championnat : une carte par question. Les matchs (buts, domicile, minutes) puis les effectifs (étrangers, âges, nationalités).
  let { code, season }: { code: string; season: string } = $props();
  const home = $derived(countryOf(app.comps.get(code)?.country_code).flag);
  const num = (v: number, d = 0) => v.toLocaleString(app.lang, { maximumFractionDigits: d });
  const pct = (v: number) => `${num(v)} %`;

  /** Matchs par saison : seulement les championnats à une phase, où « tous les scores sont là » se vérifie (chacun reçoit chacun une fois). */
  const matches = resource(async () => {
    const c = code;
    if (!SIMPLE_LEAGUES.has(c) || !app.has.match) return [];
    const rows = await q(`SELECT season, count(DISTINCT COALESCE(home_club, home_name)) AS teams, count(ft_home) AS played, sum(ft_home + ft_away) AS goals,
        count(*) FILTER (WHERE ft_home > ft_away) AS home, count(*) FILTER (WHERE ft_home = ft_away) AS draw, count(*) FILTER (WHERE ft_home < ft_away) AS away
      FROM match WHERE competition = ? GROUP BY season ORDER BY season`, [c]);
    const latest = Object.keys(app.manifest.seasons).sort().at(-1);
    return rows.map((r) => {
      const played = Number(r.played), full = Number(r.teams) * (Number(r.teams) - 1);
      return { season: r.season as string, played, goals: Number(r.goals), home: Number(r.home), draw: Number(r.draw), away: Number(r.away),
        live: r.season === latest && played < full, complete: played === full };
    }).filter((r) => r.complete || (r.live && r.played >= 50));
  });

  /** Tranches de 15 minutes, sur la saison la plus récente (au plus celle affichée) dont 98 % des buts ont leur minute. */
  const minutes = resource(async () => {
    const c = code, s = season;
    if (!SIMPLE_LEAGUES.has(c) || !app.has.match || !app.has.match_goal) return null;
    const [best] = await q(`WITH m AS (SELECT match_id, season, ft_home + ft_away AS goals FROM match WHERE competition = ? AND season <= ? AND ft_home IS NOT NULL),
        g AS (SELECT match_id, count(TRY_CAST(regexp_extract(minute, '^[0-9]+') AS INTEGER)) AS n FROM match_goal GROUP BY match_id)
      SELECT season FROM m LEFT JOIN g USING (match_id) GROUP BY season
      HAVING sum(COALESCE(g.n, 0)) >= 0.98 * sum(goals) AND sum(goals) >= 100 ORDER BY season DESC LIMIT 1`, [c, s]);
    if (!best) return null;
    const rows = await q(`SELECT least(5, greatest(0, (TRY_CAST(regexp_extract(g.minute, '^[0-9]+') AS INTEGER) - 1) // 15)) AS slot, count(*) AS n
      FROM match_goal g JOIN match m ON m.match_id = g.match_id WHERE m.competition = ? AND m.season = ? AND regexp_matches(g.minute, '^[0-9]') GROUP BY 1`, [c, best.season]);
    const counts = [0, 1, 2, 3, 4, 5].map((i) => Number(rows.find((r) => Number(r.slot) === i)?.n ?? 0));
    return { season: best.season as string, counts, total: counts.reduce((a, b) => a + b, 0) };
  });

  // Âge en années révolues au 1er août de la saison (date de naissance complète seulement).
  const AGE = `date_sub('year', CAST(b.birth_date AS DATE), make_date(CAST(substr(s.season, 1, 4) AS INTEGER), 8, 1))`;

  const trend = resource(async () => {
    const h = home, c = code;
    if (!h) return [];
    const stats = await q(`SELECT s.season, count(*) FILTER (WHERE s.nat_flag IS NOT NULL) AS known,
        count(*) FILTER (WHERE s.nat_flag IS NOT NULL AND s.nat_flag <> ?) AS foreign,
        ${app.has.birth ? `avg(CASE WHEN b.precision >= 11 THEN ${AGE} END)` : "NULL"} AS age
      FROM squad s ${app.has.birth ? "LEFT JOIN birth b ON b.player_qid = s.player_qid" : ""}
      WHERE s.competition = ? GROUP BY s.season ORDER BY s.season`, [h, c]);
    const cov = await q(`SELECT season, count(*) AS n, count(*) FILTER (WHERE players > 0) AS ok FROM club_season WHERE competition = ? GROUP BY season`, [c]);
    const by = new Map(cov.map((r) => [r.season as string, r]));
    return stats.map((r) => ({ season: r.season as string, foreign: r.known ? (100 * Number(r.foreign)) / Number(r.known) : null,
      age: r.age != null ? Number(r.age) : null, share: by.get(r.season) ? Number(by.get(r.season)!.ok) / Number(by.get(r.season)!.n) : 0 }));
  });
  // On ne trace que les saisons où au moins la moitié des clubs ont un effectif : en dessous, la courbe raconterait l'absence de pages, pas le football.
  const squads = $derived((trend.data ?? []).filter((p) => p.share >= 0.5));

  const ages = resource(async () => {
    const c = code, s = season;
    if (!app.has.birth) return null;
    const rows = await q(`SELECT CASE WHEN ${AGE} <= 20 THEN 0 WHEN ${AGE} >= 33 THEN 5 ELSE (${AGE} - 21) // 3 + 1 END AS slot, count(*) AS n
      FROM squad s JOIN birth b ON b.player_qid = s.player_qid WHERE s.competition = ? AND s.season = ? AND b.precision >= 11 GROUP BY 1`, [c, s]);
    const counts = [0, 1, 2, 3, 4, 5].map((i) => Number(rows.find((r) => Number(r.slot) === i)?.n ?? 0));
    const total = counts.reduce((a, b) => a + b, 0);
    return total ? { season: s, counts, total } : null;
  });

  const nats = resource(async () => {
    const c = code, s = season;
    return await q(`SELECT nat_flag, any_value(nationality) AS nationality, count(*) AS n, sum(count(*)) OVER () AS total FROM squad
      WHERE competition = ? AND season = ? AND nat_flag IS NOT NULL GROUP BY nat_flag ORDER BY n DESC, nat_flag LIMIT 10`, [c, s]);
  });
  const natMax = $derived(Number(nats.data?.[0]?.n ?? 1));

  const bounds = (vs: number[], pad: number, step: number) => ({ lo: Math.max(0, Math.floor((Math.min(...vs) - pad) / step) * step), hi: Math.ceil((Math.max(...vs) + pad) / step) * step });
  const short = (s: string) => s.slice(2, 4);
  /** Toutes les saisons de la première à la dernière : une saison manquante reste un trou sur l'axe. */
  const span = (seasons: string[]) => {
    if (!seasons.length) return [];
    const first = startYear(seasons[0]), last = startYear(seasons[seasons.length - 1]);
    return Array.from({ length: last - first + 1 }, (_, i) => (seasons[0].includes("/") ? `${first + i}/${String(first + i + 1).slice(2)}` : String(first + i)));
  };
  /** Une courbe : la valeur en tête est celle de la saison affichée, sinon la dernière connue. */
  function line(points: { season: string; v: number | null }[], pad: number, step: number) {
    const pts = points.filter((p): p is { season: string; v: number } => p.v != null);
    if (pts.length < 2) return null;
    const labels = span(pts.map((p) => p.season)), by = new Map(pts.map((p) => [p.season, p.v]));
    return { labels, values: labels.map((s) => by.get(s) ?? null), ...bounds(pts.map((p) => p.v), pad, step), mark: labels.indexOf(season), head: pts.find((p) => p.season === season) ?? pts[pts.length - 1] };
  }
  const goals = $derived(line((matches.data ?? []).map((m) => ({ season: m.season, v: m.goals / m.played })), 0.1, 0.5));
  const foreign = $derived(line(squads.map((p) => ({ season: p.season, v: p.foreign })), 3, 10));
  const age = $derived(line(squads.map((p) => ({ season: p.season, v: p.age })), 0.3, 1));
  const results = $derived.by(() => {
    const ms = matches.data ?? [];
    if (!ms.length) return null;
    const labels = span(ms.map((m) => m.season));
    return { labels, rows: labels.map((s) => ms.find((m) => m.season === s)), mark: labels.indexOf(season), head: ms.find((m) => m.season === season) ?? ms[ms.length - 1] };
  });
  const SIDES = [["home", "trHome", "var(--accent)"], ["draw", "trDraw", "color-mix(in srgb, var(--muted) 40%, var(--surface))"], ["away", "trAway", "var(--info)"]] as const;
  const live = (s: string) => { const m = matches.data?.find((x) => x.season === s); return m?.live ? `${t("trLive")}, ${m.played} ${t("trMatches")}` : null; };

  const SLOTS = ["1-15", "16-30", "31-45", "46-60", "61-75", "76-90+"];
  const AGE_TICKS = ["≤20", "21-23", "24-26", "27-29", "30-32", "33+"];
  const ageLabels = $derived([t("trUnder"), ...["21-23", "24-26", "27-29", "30-32"].map((r) => `${r} ${t("trYears")}`), t("trOver")]);
  const loading = $derived((trend.loading && !trend.data) || (matches.loading && !matches.data));
</script>

{#snippet head(title: string, value: string | null, when: string, note: string)}
  <header class="mb-3">
    <div class="flex flex-wrap items-baseline gap-x-2">
      <h2 class="text-base font-bold">{title}</h2>
      <span class="text-sm text-muted">{when}</span>
      {#if value}<span class="display ml-auto text-2xl font-extrabold tabular-nums">{value}</span>{/if}
    </div>
    <p class="mt-0.5 text-xs text-muted">{note}</p>
  </header>
{/snippet}

{#if loading}
  <Spinner />
{:else if goals || foreign || age || ages.data || nats.data?.length}
  <div class="mt-6 grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-2 lg:[&>section:last-of-type:nth-of-type(odd)]:col-span-2">
    {#if goals}
      <section class="card min-w-0 p-4 sm:p-5">
        {@render head(t("trGoals"), num(goals.head.v, 2), goals.head.season, t("trGoalsNote"))}
        <Chart kind="line" label={t("trGoals")} labels={goals.labels} ticks={goals.labels.map(short)} lo={goals.lo} hi={goals.hi} mark={goals.mark} fmt={(v) => num(v, 2)}
          series={[{ name: t("trGoals"), color: "var(--accent)", values: goals.values }]} note={(i) => live(goals.labels[i])} />
      </section>
    {/if}
    {#if results}
      <section class="card min-w-0 p-4 sm:p-5">
        {@render head(t("trSides"), null, results.head.season, t("trGoalsNote"))}
        <ul class="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
          {#each SIDES as [k, key, color]}
            <li class="flex items-center gap-1.5"><span class="size-2.5 rounded-sm" style:background={color} aria-hidden="true"></span>{t(key)}
              <span class="font-bold tabular-nums">{pct((100 * results.head[k]) / results.head.played)}</span></li>
          {/each}
        </ul>
        <Chart kind="stack" label={t("trSides")} labels={results.labels} ticks={results.labels.map(short)} hi={100} mark={results.mark} fmt={pct}
          series={SIDES.map(([k, key, color]) => ({ name: t(key), color, values: results.rows.map((m) => (m ? (100 * m[k]) / m.played : null)) }))} note={(i) => live(results.labels[i])} />
      </section>
    {/if}
    {#if foreign}
      <section class="card min-w-0 p-4 sm:p-5">
        {@render head(t("trForeign"), pct(foreign.head.v), foreign.head.season, t("trForeignNote"))}
        <Chart kind="line" label={t("trForeign")} labels={foreign.labels} ticks={foreign.labels.map(short)} lo={foreign.lo} hi={Math.min(100, foreign.hi)} mark={foreign.mark} fmt={pct}
          series={[{ name: t("trForeign"), color: "var(--accent)", values: foreign.values }]} />
      </section>
    {/if}
    {#if age}
      <section class="card min-w-0 p-4 sm:p-5">
        {@render head(t("trAge"), num(age.head.v, 1), age.head.season, t("trAgeNote"))}
        <Chart kind="line" label={t("trAge")} labels={age.labels} ticks={age.labels.map(short)} lo={age.lo} hi={age.hi} mark={age.mark} fmt={(v) => num(v, 1)}
          series={[{ name: t("trAge"), color: "var(--accent)", values: age.values }]} />
      </section>
    {/if}
    {#if minutes.data}
      {@const m = minutes.data}
      <section class="card min-w-0 p-4 sm:p-5">
        {@render head(t("trMinutes"), null, m.season, t("trMinutesNote"))}
        <Chart kind="bars" label={t("trMinutes")} labels={SLOTS.map((s) => `${s} min`)} ticks={SLOTS} hi={Math.ceil((100 * Math.max(...m.counts)) / m.total / 10) * 10} fmt={pct}
          series={[{ name: t("trMinutes"), color: "var(--accent)", values: m.counts.map((n) => (100 * n) / m.total) }]} note={(i) => `${m.counts[i]} ${t("trGoalsUnit")}`} />
      </section>
    {/if}
    {#if ages.data}
      {@const a = ages.data}
      <section class="card min-w-0 p-4 sm:p-5">
        {@render head(t("trAges"), null, a.season, t("trAgeNote"))}
        <Chart kind="bars" label={t("trAges")} labels={ageLabels} ticks={AGE_TICKS} hi={Math.ceil((100 * Math.max(...a.counts)) / a.total / 10) * 10} fmt={pct}
          series={[{ name: t("trAges"), color: "var(--accent)", values: a.counts.map((n) => (100 * n) / a.total) }]} note={(i) => `${a.counts[i]} ${t("trPlayers")}`} />
      </section>
    {/if}
  </div>
  {#if nats.data?.length}
    <section class="card mt-4 p-4 sm:p-5">
      {@render head(t("trNats"), null, season, t("trNatsNote"))}
      <ul class="gap-x-8 sm:columns-2">
        {#each nats.data as n (n.nat_flag)}
          <li class="grid break-inside-avoid grid-cols-[1.25rem_1fr_auto_3rem] items-center gap-x-2 rounded-md py-1 text-sm hover:bg-surface-2">
            <Flag code={n.nat_flag} label={n.nationality} size={16} />
            <span class="truncate">{natLabel(n.nat_flag, n.nationality)}</span><span class="font-semibold tabular-nums">{n.n}</span>
            <span class="text-right text-xs tabular-nums text-muted">{pct((100 * Number(n.n)) / Number(n.total))}</span>
            <span class="col-span-4 mt-1 h-1 overflow-hidden rounded-full bg-surface-2" aria-hidden="true"><span class="block h-full rounded-full bg-accent" style:width="{Math.max(2, (100 * Number(n.n)) / natMax)}%"></span></span>
          </li>
        {/each}
      </ul>
    </section>
  {/if}
{:else}
  <p class="card mt-6 p-5 text-muted">{t("trNone")}</p>
{/if}
