<script lang="ts">
  import { app, countryOf, t } from "../lib/app.svelte";
  import { q } from "../lib/db";
  import { resource } from "../lib/resource.svelte";
  import { SIMPLE_LEAGUES } from "../lib/format";
  import { AGE_SQL, AGE_TICKS, ageLabels, seasonLine, seasonSpan, shortSeason } from "../lib/trends";
  import Chart from "./Chart.svelte";
  import NatBars from "./NatBars.svelte";
  import Spinner from "./Spinner.svelte";
  import StatCard from "./StatCard.svelte";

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

  const trend = resource(async () => {
    const h = home, c = code;
    if (!h) return [];
    const stats = await q(`SELECT s.season, count(*) FILTER (WHERE s.nat_flag IS NOT NULL) AS known,
        count(*) FILTER (WHERE s.nat_flag IS NOT NULL AND s.nat_flag <> ?) AS foreign,
        ${app.has.birth ? `avg(CASE WHEN b.precision >= 11 THEN ${AGE_SQL} END)` : "NULL"} AS age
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
    const rows = await q(`SELECT CASE WHEN ${AGE_SQL} <= 20 THEN 0 WHEN ${AGE_SQL} >= 33 THEN 5 ELSE (${AGE_SQL} - 21) // 3 + 1 END AS slot, count(*) AS n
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

  const goals = $derived(seasonLine((matches.data ?? []).map((m) => ({ season: m.season, v: m.goals / m.played })), season, 0.1, 0.5));
  const foreign = $derived(seasonLine(squads.map((p) => ({ season: p.season, v: p.foreign })), season, 3, 10));
  const age = $derived(seasonLine(squads.map((p) => ({ season: p.season, v: p.age })), season, 0.3, 1));
  const results = $derived.by(() => {
    const ms = matches.data ?? [];
    if (!ms.length) return null;
    const labels = seasonSpan(ms.map((m) => m.season));
    return { labels, rows: labels.map((s) => ms.find((m) => m.season === s)), mark: labels.indexOf(season), head: ms.find((m) => m.season === season) ?? ms[ms.length - 1] };
  });
  const SIDES = [["home", "trHome", "var(--accent)"], ["draw", "trDraw", "color-mix(in srgb, var(--muted) 40%, var(--surface))"], ["away", "trAway", "var(--info)"]] as const;
  const live = (s: string) => { const m = matches.data?.find((x) => x.season === s); return m?.live ? `${t("trLive")}, ${m.played} ${t("trMatches")}` : null; };

  const SLOTS = ["1-15", "16-30", "31-45", "46-60", "61-75", "76-90+"];
  const loading = $derived((trend.loading && !trend.data) || (matches.loading && !matches.data));
</script>

{#if loading}
  <Spinner />
{:else if goals || foreign || age || ages.data || nats.data?.length}
  <div class="mt-6 grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-2 lg:[&>section:last-of-type:nth-of-type(odd)]:col-span-2">
    {#if goals}
      <StatCard title={t("trGoals")} when={goals.head.season} value={num(goals.head.v, 2)} note={t("trGoalsNote")}>
        <Chart kind="line" label={t("trGoals")} labels={goals.labels} ticks={goals.labels.map(shortSeason)} lo={goals.lo} hi={goals.hi} mark={goals.mark} fmt={(v) => num(v, 2)}
          series={[{ name: t("trGoals"), color: "var(--accent)", values: goals.values }]} note={(i) => live(goals.labels[i])} />
      </StatCard>
    {/if}
    {#if results}
      <StatCard title={t("trSides")} when={results.head.season} note={t("trGoalsNote")}>
        <ul class="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
          {#each SIDES as [k, key, color]}
            <li class="flex items-center gap-1.5"><span class="size-2.5 rounded-sm" style:background={color} aria-hidden="true"></span>{t(key)}
              <span class="font-bold tabular-nums">{pct((100 * results.head[k]) / results.head.played)}</span></li>
          {/each}
        </ul>
        <Chart kind="stack" label={t("trSides")} labels={results.labels} ticks={results.labels.map(shortSeason)} hi={100} mark={results.mark} fmt={pct}
          series={SIDES.map(([k, key, color]) => ({ name: t(key), color, values: results.rows.map((m) => (m ? (100 * m[k]) / m.played : null)) }))} note={(i) => live(results.labels[i])} />
      </StatCard>
    {/if}
    {#if foreign}
      <StatCard title={t("trForeign")} when={foreign.head.season} value={pct(foreign.head.v)} note={t("trForeignNote")}>
        <Chart kind="line" label={t("trForeign")} labels={foreign.labels} ticks={foreign.labels.map(shortSeason)} lo={foreign.lo} hi={Math.min(100, foreign.hi)} mark={foreign.mark} fmt={pct}
          series={[{ name: t("trForeign"), color: "var(--accent)", values: foreign.values }]} />
      </StatCard>
    {/if}
    {#if age}
      <StatCard title={t("trAge")} when={age.head.season} value={num(age.head.v, 1)} note={t("trAgeNote")}>
        <Chart kind="line" label={t("trAge")} labels={age.labels} ticks={age.labels.map(shortSeason)} lo={age.lo} hi={age.hi} mark={age.mark} fmt={(v) => num(v, 1)}
          series={[{ name: t("trAge"), color: "var(--accent)", values: age.values }]} />
      </StatCard>
    {/if}
    {#if minutes.data}
      {@const m = minutes.data}
      <StatCard title={t("trMinutes")} when={m.season} note={t("trMinutesNote")}>
        <Chart kind="bars" label={t("trMinutes")} labels={SLOTS.map((s) => `${s} min`)} ticks={SLOTS} hi={Math.ceil((100 * Math.max(...m.counts)) / m.total / 10) * 10} fmt={pct}
          series={[{ name: t("trMinutes"), color: "var(--accent)", values: m.counts.map((n) => (100 * n) / m.total) }]} note={(i) => `${m.counts[i]} ${t("trGoalsUnit")}`} />
      </StatCard>
    {/if}
    {#if ages.data}
      {@const a = ages.data}
      <StatCard title={t("trAges")} when={a.season} note={t("trAgeNote")}>
        <Chart kind="bars" label={t("trAges")} labels={ageLabels()} ticks={AGE_TICKS} hi={Math.ceil((100 * Math.max(...a.counts)) / a.total / 10) * 10} fmt={pct}
          series={[{ name: t("trAges"), color: "var(--accent)", values: a.counts.map((n) => (100 * n) / a.total) }]} note={(i) => `${a.counts[i]} ${t("trPlayers")}`} />
      </StatCard>
    {/if}
  </div>
  {#if nats.data?.length}
    <div class="mt-4">
    <StatCard title={t("trNats")} when={season} note={t("trNatsNote")}>
      <NatBars rows={nats.data} />
    </StatCard>
    </div>
  {/if}
{:else}
  <p class="card mt-6 p-5 text-muted">{t("trNone")}</p>
{/if}
