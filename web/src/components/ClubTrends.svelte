<script lang="ts">
  import { app, enc, href, startYear, t, type Row } from "../lib/app.svelte";
  import { q } from "../lib/db";
  import { resource } from "../lib/resource.svelte";
  import { seniorTeam } from "../lib/format";
  import { AGE_SQL, AGE_TICKS, ageLabels, ageSlot, bounds, seasonLine, shortSeason } from "../lib/trends";
  import Chart from "./Chart.svelte";
  import Flag from "./Flag.svelte";
  import NatBars from "./NatBars.svelte";
  import Spinner from "./Spinner.svelte";
  import StatCard from "./StatCard.svelte";

  // Onglet Statistiques d'un club : comment l'effectif a changé au fil des saisons (face au championnat), puis ce qu'il est la saison affichée.
  let { club, name, qid, season, home }: { club: string; name: string; qid: string | null; season: string; home: string | null } = $props();
  const FULL = 15;                       // en dessous, la page de la saison est trop incomplète pour une moyenne
  const num = (v: number, d = 0) => v.toLocaleString(app.lang, { maximumFractionDigits: d });
  const pct = (v: number) => `${num(v)} %`;
  const mean = (vs: number[]) => (vs.length ? vs.reduce((a, b) => a + b, 0) / vs.length : null);

  const res = resource(async () => {
    const c = club, own = qid, h = home;
    const squad = await q(`SELECT s.season, COALESCE(s.player_qid, 'name:' || s.player) AS key, s.player, s.nationality, s.nat_flag,
        ${app.has.birth ? `CASE WHEN b.precision >= 11 THEN ${AGE_SQL} END` : "NULL"} AS age
      FROM squad s ${app.has.birth ? "LEFT JOIN birth b ON b.player_qid = s.player_qid" : ""} WHERE s.club = ? ORDER BY s.season`, [c]);
    // Le même chiffre pour tout le championnat de la saison, quand au moins la moitié de ses clubs ont un effectif.
    const league = await q(`WITH mine AS (SELECT season, competition FROM club_season WHERE club = ?),
        cov AS (SELECT season, competition FROM club_season JOIN mine USING (season, competition) GROUP BY season, competition HAVING 2 * count(*) FILTER (WHERE players > 0) >= count(*))
      SELECT s.season, ${app.has.birth ? `avg(CASE WHEN b.precision >= 11 THEN ${AGE_SQL} END)` : "NULL"} AS age,
        100.0 * count(*) FILTER (WHERE s.nat_flag IS NOT NULL AND s.nat_flag <> ?) / NULLIF(count(s.nat_flag), 0) AS foreign
      FROM squad s JOIN cov USING (season, competition) ${app.has.birth ? "LEFT JOIN birth b ON b.player_qid = s.player_qid" : ""} GROUP BY s.season`, [c, h ?? ""]);
    const rows = app.has.career ? await q(`SELECT COALESCE(c.player_qid, 'name:' || c.player) AS key, c.club_name, c.club_link, c.start_year, c.end_year, c.loan, c.apps, w.wikidata_qid AS qid, w.lat, w.lon
        FROM career c LEFT JOIN club w ON ${app.careerHasClubQid ? "w.wikidata_qid = c.club_qid" : "w.wikipedia_title = c.club_link"}
        WHERE COALESCE(c.player_qid, 'name:' || c.player) IN (SELECT COALESCE(player_qid, 'name:' || player) FROM squad WHERE club = ?) ORDER BY c.seq`, [c]) : [];
    const senior = seniorTeam(rows);                     // la réserve du club compte comme le club
    const careers = new Map<string, Row[]>();
    for (const r of rows) {
      const s = senior(r);
      const spell: Row = { ...r, self: Boolean((own && s.qid === own) || s.club_link === c) };
      careers.set(r.key as string, [...(careers.get(r.key as string) ?? []), spell]);
    }
    const bySeason = new Map<string, Map<string, Row>>();
    for (const r of squad) {
      if (!bySeason.has(r.season as string)) bySeason.set(r.season as string, new Map());
      bySeason.get(r.season as string)!.set(r.key as string, r);
    }
    return { bySeason, careers, league: new Map(league.map((r) => [r.season as string, r])) };
  });

  /** Une ligne par saison à l'effectif suffisant. */
  const years = $derived.by(() => {
    const d = res.data;
    if (!d) return [];
    const full = [...d.bySeason].filter(([, m]) => m.size >= FULL);
    return full.map(([s, m]) => {
      const players = [...m.values()];
      const known = players.filter((p) => p.nat_flag);
      const prev = full.find(([x]) => startYear(x) === startYear(s) - 1)?.[1];
      const withCareer = players.filter((p) => d.careers.has(p.key as string));
      const debuts = withCareer.filter((p) => d.careers.get(p.key as string)![0].self).length;
      return {
        season: s,
        age: mean(players.filter((p) => p.age != null).map((p) => Number(p.age))),
        foreign: home && known.length ? (100 * known.filter((p) => p.nat_flag !== home).length) / known.length : null,
        fresh: prev ? (100 * players.filter((p) => !prev.has(p.key as string)).length) / players.length : null,
        debut: withCareer.length >= 0.8 * players.length ? (100 * debuts) / withCareer.length : null,
        debuts,
      };
    });
  });

  /** Courbe du club et, sur les mêmes saisons, celle du championnat. */
  function versus(key: "age" | "foreign", pad: number, step: number) {
    const own = seasonLine(years.map((y) => ({ season: y.season, v: y[key] })), season, pad, step);
    if (!own) return null;
    const other = own.labels.map((s) => { const v = res.data!.league.get(s)?.[key]; return v != null ? Number(v) : null; });
    return { ...own, ...bounds([...own.values, ...other].filter((v): v is number => v != null), pad, step),
      series: [{ name, color: "var(--accent)", values: own.values }, { name: t("league"), color: "var(--muted)", values: other }] };
  }
  const age = $derived(versus("age", 0.3, 1));
  const foreign = $derived(versus("foreign", 3, 10));
  const fresh = $derived(seasonLine(years.map((y) => ({ season: y.season, v: y.fresh })), season, 0, 10));
  const debut = $derived(seasonLine(years.map((y) => ({ season: y.season, v: y.debut })), season, 3, 10));

  // La saison affichée : âges, ancienneté au club, et (saison en cours seulement) expérience en carrière.
  const now = $derived([...(res.data?.bySeason.get(season)?.values() ?? [])]);
  const histogram = (values: number[], slot: (v: number) => number, n: number) => {
    const counts = Array.from({ length: n }, () => 0);
    for (const v of values) counts[slot(v)]++;
    return values.length ? { counts, total: values.length, hi: Math.ceil((100 * Math.max(...counts)) / values.length / 10) * 10 } : null;
  };
  const share = (h: { counts: number[]; total: number }) => h.counts.map((n) => (100 * n) / h.total);
  const ages = $derived(histogram(now.filter((p) => p.age != null).map((p) => Number(p.age)), ageSlot, 6));

  /** Saisons passées au club depuis l'arrivée (un retour de prêt n'en est pas une) ; rien si la carrière ne couvre pas la saison affichée. */
  function tenureOf(path: Row[], year: number) {
    const before = path.filter((r) => r.start_year != null && Number(r.start_year) <= year);
    let i = before.map((r) => Boolean(r.self)).lastIndexOf(true);
    if (i < 0 || (before[i].end_year != null && Number(before[i].end_year) < year)) return null;
    for (let j = i - 1; j >= 0; j--) {
      if (before[j].self) i = j;
      else if (!before[j].loan) break;
    }
    return year - Number(before[i].start_year) + 1;
  }
  const tenure = $derived(histogram(now.flatMap((p) => { const v = tenureOf(res.data?.careers.get(p.key as string) ?? [], startYear(season)); return v != null ? [Math.max(1, v)] : []; }),
    (v) => (v <= 3 ? v - 1 : v <= 5 ? 3 : 4), 5));

  const latest = $derived(Object.keys(app.manifest.seasons).sort().at(-1));
  const matches = $derived(season === latest ? now.flatMap((p) => {
    const spells = (res.data?.careers.get(p.key as string) ?? []).filter((r) => r.apps != null);
    return spells.length ? [spells.reduce((n, r) => n + Number(r.apps), 0)] : [];
  }) : []);
  const experience = $derived(histogram(matches, (v) => (v < 50 ? 0 : v < 150 ? 1 : v < 300 ? 2 : 3), 4));
  const EXPERIENCE = ["<50", "50-149", "150-299", "300+"];

  // Toute la période : les joueurs restés le plus de saisons, et les pays passés par le club.
  const first = $derived(res.data ? [...res.data.bySeason.keys()][0] ?? "" : "");
  const everyone = $derived.by(() => {
    const m = new Map<string, Row>();
    for (const [s, players] of res.data?.bySeason ?? []) {
      for (const [key, p] of players) m.set(key, { ...p, nat_flag: p.nat_flag ?? m.get(key)?.nat_flag ?? null, n: Number(m.get(key)?.n ?? 0) + 1, last: s });
    }
    return [...m.values()];
  });
  const loyal = $derived(everyone.filter((p) => Number(p.n) >= 3).sort((a, b) => Number(b.n) - Number(a.n) || String(b.last).localeCompare(String(a.last)) || String(a.player).localeCompare(String(b.player))).slice(0, 6));
  const nats = $derived.by(() => {
    const m = new Map<string, Row>();
    const known = everyone.filter((p) => p.nat_flag);
    for (const p of known) m.set(p.nat_flag as string, { nat_flag: p.nat_flag, nationality: p.nationality, n: Number(m.get(p.nat_flag as string)?.n ?? 0) + 1, total: known.length });
    return { count: m.size, rows: [...m.values()].sort((a, b) => Number(b.n) - Number(a.n) || String(a.nat_flag).localeCompare(String(b.nat_flag))).slice(0, 10) };
  });
</script>

{#snippet legend()}
  <ul class="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
    {#each [[name, "var(--accent)"], [t("league"), "var(--muted)"]] as [label, color]}
      <li class="flex items-center gap-1.5"><span class="h-0.5 w-4 rounded-full" style:background={color} aria-hidden="true"></span>{label}</li>
    {/each}
  </ul>
{/snippet}

{#if res.loading && !res.data}
  <Spinner />
{:else if res.data}
  <div class="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-2 lg:[&>section:last-of-type:nth-of-type(odd)]:col-span-2">
    {#if age}
      <StatCard title={t("trAge")} when={age.head.season} value={num(age.head.v, 1)} note={t("trAgeNote")}>
        {@render legend()}
        <Chart kind="line" label={t("trAge")} labels={age.labels} ticks={age.labels.map(shortSeason)} lo={age.lo} hi={age.hi} mark={age.mark} fmt={(v) => num(v, 1)} series={age.series} />
      </StatCard>
    {/if}
    {#if foreign}
      <StatCard title={t("trForeign")} when={foreign.head.season} value={pct(foreign.head.v)} note={t("clForeignNote")}>
        {@render legend()}
        <Chart kind="line" label={t("trForeign")} labels={foreign.labels} ticks={foreign.labels.map(shortSeason)} lo={foreign.lo} hi={Math.min(100, foreign.hi)} mark={foreign.mark} fmt={pct} series={foreign.series} />
      </StatCard>
    {/if}
    {#if fresh}
      <StatCard title={t("clFresh")} when={fresh.head.season} value={pct(fresh.head.v)} note={t("clFreshNote")}>
        <Chart kind="bars" label={t("clFresh")} labels={fresh.labels} ticks={fresh.labels.map(shortSeason)} hi={Math.min(100, fresh.hi)} mark={fresh.mark} fmt={pct}
          series={[{ name: t("clFresh"), color: "var(--accent)", values: fresh.values }]} />
      </StatCard>
    {/if}
    {#if debut}
      <StatCard title={t("clDebut")} when={debut.head.season} value={pct(debut.head.v)} note={t("clDebutNote")}>
        <Chart kind="line" label={t("clDebut")} labels={debut.labels} ticks={debut.labels.map(shortSeason)} lo={debut.lo} hi={Math.min(100, debut.hi)} mark={debut.mark} fmt={pct}
          series={[{ name: t("clDebut"), color: "var(--accent)", values: debut.values }]} note={(i) => { const y = years.find((x) => x.season === debut!.labels[i]); return y ? `${y.debuts} ${t("trPlayers")}` : null; }} />
      </StatCard>
    {/if}
    {#if ages}
      <StatCard title={t("trAges")} when={season} note={t("trAgeNote")}>
        <Chart kind="bars" label={t("trAges")} labels={ageLabels()} ticks={AGE_TICKS} hi={ages.hi} fmt={pct}
          series={[{ name: t("trAges"), color: "var(--accent)", values: share(ages) }]} note={(i) => `${ages!.counts[i]} ${t("trPlayers")}`} />
      </StatCard>
    {/if}
    {#if tenure}
      <StatCard title={t("clTenure")} when={season} note={`${t("clTenureNote")} ${tenure.total} / ${now.length} ${t("trPlayers")}.`}>
        <Chart kind="bars" label={t("clTenure")} labels={[1, 2, 3, 4, 5].map((i) => t(`clTenure${i}`))} ticks={["1", "2", "3", "4-5", "6+"]} hi={tenure.hi} fmt={pct}
          series={[{ name: t("clTenure"), color: "var(--accent)", values: share(tenure) }]} note={(i) => `${tenure!.counts[i]} ${t("trPlayers")}`} />
      </StatCard>
    {/if}
    {#if experience}
      <StatCard title={t("clExp")} when={season} value={num(mean(matches)!)} note={t("clExpNote")}>
        <Chart kind="bars" label={t("clExp")} labels={EXPERIENCE.map((x) => `${x} ${t("trMatches")}`)} ticks={EXPERIENCE} hi={experience.hi} fmt={pct}
          series={[{ name: t("clExp"), color: "var(--accent)", values: share(experience) }]} note={(i) => `${experience!.counts[i]} ${t("trPlayers")}`} />
      </StatCard>
    {/if}
    {#if loyal.length}
      <StatCard title={t("clLoyal")} note={`${t("clLoyalNote")} ${first}.`}>
        <ol class="divide-y divide-line/40">
          {#each loyal as p (p.key)}
            <li class="relative grid grid-cols-[auto_1fr_auto] items-center gap-2 py-2 text-sm hover:bg-surface-2">
              <Flag code={p.nat_flag as string | null} label={p.nationality as string} size={16} />
              <a class="truncate font-medium after:absolute after:inset-0 hover:text-accent hover:underline" href={href("player", enc(String(p.key)))}>{p.player}</a>
              <span class="tabular-nums text-muted"><strong class="display text-base font-bold text-fg">{p.n}</strong> {t("clSeasons")}</span>
            </li>
          {/each}
        </ol>
      </StatCard>
    {/if}
  </div>
  {#if nats.rows.length}
    <div class="mt-4">
      <StatCard title={t("clNats")} value={num(nats.count)} note={`${t("clNatsNote")} ${first}.`}><NatBars rows={nats.rows} /></StatCard>
    </div>
  {/if}
{/if}
