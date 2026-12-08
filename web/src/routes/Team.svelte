<script lang="ts">
  // Fiche d'une sélection (tables `national_team*`, Wikipedia anglaise) : écusson et classement FIFA, puis Aperçu, Effectif (le dernier connu), Matchs et Palmarès.
  import { app, enc, href, page, route, t, type Row } from "../lib/app.svelte";
  import { q } from "../lib/db";
  import { resource } from "../lib/resource.svelte";
  import { ageAt, nationalTeam, wikiUrl } from "../lib/format";
  import { NATIONAL, isNational } from "../lib/ofcomps";
  import Crumbs from "../components/Crumbs.svelte";
  import ErrorBox from "../components/ErrorBox.svelte";
  import Flag from "../components/Flag.svelte";
  import NotFound from "../components/NotFound.svelte";
  import Segmented from "../components/Segmented.svelte";
  import Spinner from "../components/Spinner.svelte";
  import WikiButton from "../components/WikiButton.svelte";

  let { title }: { title: string } = $props();

  // La source des matchs nomme quelques sélections autrement que Wikipedia.
  const MATCH_NAME: Record<string, string> = { "Chinese Taipei": "Taiwan" };
  const res = resource(async () => {
    const id = title;
    if (!app.has.national_team) return null;
    const [team] = await q(`SELECT *, CAST(squad_date AS VARCHAR) AS squad_day FROM national_team WHERE title = ?`, [id]);
    if (!team) return null;
    const records = await q(`SELECT competition, appearances, best FROM national_team_record WHERE title = ? ORDER BY seq`, [id]);
    const honours = await q(`SELECT competition, place, years FROM national_team_honour WHERE title = ? ORDER BY seq`, [id]);
    // `known` : seul un joueur présent dans un effectif de club a une fiche.
    const squad = await q(`SELECT shirt_number, position, player_name, player_qid, CAST(birth_date AS VARCHAR) AS born, caps, goals, club_name, club, captain,
        player_qid IN (SELECT player_qid FROM squad WHERE player_qid IS NOT NULL) AS known
      FROM national_team_squad WHERE title = ? ORDER BY shirt_number NULLS LAST, seq`, [id]);
    const name = MATCH_NAME[team.name as string] ?? (team.name as string);
    const matches = app.has.match ? (await q(`SELECT competition, CAST(match_date AS VARCHAR) AS day, home_name, away_name, ft_home, ft_away, et_home, et_away, pen_home, pen_away
        FROM match WHERE (home_name = ? OR away_name = ?) AND ft_home IS NOT NULL ORDER BY match_date DESC NULLS LAST`, [name, name])).filter((m) => isNational(m.competition as string)) : [];
    return { team, records, honours, squad, matches, name };
  });
  const d = $derived(res.data);
  const nt = $derived(nationalTeam(String(d?.team.name ?? "")));
  $effect(() => { page.name = d ? nt.name : null; return () => { page.name = null; }; });

  type Tab = "overview" | "squad" | "matches" | "honours";
  const tabs = $derived<Tab[]>(["overview", ...(d?.squad.length ? ["squad" as const] : []), ...(d?.matches.length ? ["matches" as const] : []), ...(d?.honours.length ? ["honours" as const] : [])]);
  const tab = $derived.by<Tab>(() => { const want = route.query.get("tab") as Tab | null; return want && tabs.includes(want) ? want : "overview"; });
  const setTab = (v: Tab) => (location.hash = `#/${route.lang}/${route.parts.map(encodeURIComponent).join("/")}?tab=${v}`);
  const TAB_LABEL = { overview: "ovTab", squad: "sqTab", matches: "selMatches", honours: "honours" } as const;

  // Les pages sources sont en anglais : mois, tours et compétitions les plus courants sont traduits, le reste est laissé tel quel.
  const FR: [RegExp, string][] = [
    [/January/g, "janvier"], [/February/g, "février"], [/March/g, "mars"], [/April/g, "avril"], [/May(?=[ –-]|$)/g, "mai"], [/June/g, "juin"], [/July/g, "juillet"], [/August/g, "août"],
    [/September/g, "septembre"], [/October/g, "octobre"], [/November/g, "novembre"], [/December/g, "décembre"],
    [/(?<!of )Champions\b(?! League)/g, "Vainqueur"], [/Winners\b/g, "Vainqueur"], [/Runners?[- ]up/g, "Finaliste"], [/Third[- ]place/g, "Troisième"], [/Fourth[- ]place/g, "Quatrième"],
    [/Quarter[- ]?finals?/gi, "Quarts de finale"], [/Semi[- ]?finals?/gi, "Demi-finales"], [/Round of 16/gi, "Huitièmes de finale"], [/Round of 32/gi, "Seizièmes de finale"],
    [/Group [Ss]tage/g, "Phase de groupes"], [/First round/gi, "Premier tour"], [/Second round/gi, "Deuxième tour"], [/Gold( [Mm]edal(ists)?)?\b(?! Cup)/g, "Or"], [/Silver( [Mm]edal(ists)?)?\b/g, "Argent"], [/Bronze( [Mm]edal(ists)?)?\b/g, "Bronze"],
    [/FIFA World Cup|^World Cup/g, "Coupe du monde"], [/(UEFA )?European Championship/g, "Euro"], [/Africa Cup of Nations/g, "Coupe d'Afrique des nations"], [/(AFC )?Asian Cup/g, "Coupe d'Asie"],
    [/(FIFA )?Confederations Cup/g, "Coupe des confédérations"], [/Olympic Games/g, "Jeux olympiques"], [/(UEFA |CONCACAF )?Nations League( Finals)?/g, "Ligue des nations"],
    [/(janvier|février|mars|avril|mai|juin|juillet|août|septembre|octobre|novembre|décembre) (\d{1,2}), (\d{4})/g, "$2 $1 $3"],
    [/\(first in (\d{4}), last in (\d{4})\)/g, "(de $1 à $2)"], [/\(first in (\d{4}(?:[–-]\d{2})?)\)/g, "(depuis $1)"],
  ];
  const say = (v: unknown) => (v == null || v === "" ? "-" : app.lang === "fr" ? FR.reduce((s, [a, b]) => s.replace(a, b), String(v)) : String(v));

  const day = (iso: string | null, opts: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", year: "numeric" }) =>
    iso ? new Date(iso.slice(0, 10) + "T00:00:00").toLocaleDateString(app.lang, opts) : "-";
  const confederation = $derived(String(d?.team.confederation ?? "").replace(/\s*\(.*\)$/, ""));
  const ranks = $derived(d ? ([["tmRank", d.team.rank, d.team.rank_date], ["tmRankHigh", d.team.rank_high, d.team.rank_high_date], ["tmRankLow", d.team.rank_low, d.team.rank_low_date]] as const).filter((r) => r[1] != null) : []);
  const facts = $derived(d ? ([["tmNickname", d.team.nickname], ["tmConfederation", d.team.confederation], ["tmAssociation", d.team.association], ["selCoach", d.team.coach],
    ["tnCaptain", d.team.captain], ["tmStadium", d.team.home_stadium], ["tmMostCaps", d.team.most_caps], ["tmTopScorer", d.team.top_scorer], ["tmCode", d.team.fifa_code]] as const).filter((f) => f[1]) : []);
  const feats = $derived(d ? ([["tmFirstGame", d.team.first_game], ["tmBiggestWin", d.team.biggest_win], ["tmBiggestLoss", d.team.biggest_loss]] as const).filter((f) => f[1]).map(([k, v]) => [k, say(v)] as const) : []);

  const POS = ["GK", "DF", "MF", "FW", null] as const;
  const asOf = $derived((d?.team.squad_day as string | null) ?? new Date().toISOString().slice(0, 10));
  const ageOf = (born: unknown) => (born ? ageAt(String(born), Number(asOf.slice(0, 4)), Number(asOf.slice(5, 7)), Number(asOf.slice(8, 10))) : null);
  const meanAge = $derived.by(() => { const a = (d?.squad ?? []).map((r) => ageOf(r.born)); return a.length && a.every((x) => x != null) ? a.reduce((s: number, x) => s + x!, 0) / a.length : null; });

  const outcome = (m: Row) => {
    const home = m.home_name === d!.name;
    const f = Number(m.et_home ?? m.ft_home), a = Number(m.et_away ?? m.ft_away);
    const [gf, ga] = home ? [f, a] : [a, f];
    return { home, gf, ga, r: (gf > ga ? "w" : gf < ga ? "l" : "d") as "w" | "d" | "l", opponent: String(home ? m.away_name : m.home_name) };
  };
  const record = $derived.by(() => {
    const out = { n: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0 };
    for (const m of d?.matches ?? []) { const o = outcome(m); out.n++; out[o.r]++; out.gf += o.gf; out.ga += o.ga; }
    return out;
  });
  const totals = $derived([["selMatches", record.n], ["selWins", record.w], ["selDraws", record.d], ["selLosses", record.l], ["selFor", record.gf], ["selAgainst", record.ga]] as const);
  let shown = $state(20);
  $effect(() => { title; shown = 20; });
  const TONE = { w: "bg-accent-soft text-accent", d: "bg-surface-2 text-muted", l: "bg-bad-soft text-bad" } as const;
  const LETTER = { w: "selW", d: "selD", l: "selL" } as const;
  const compLabel = (code: string) => NATIONAL[code]?.[app.lang === "fr" ? "fr" : "en"] ?? code;

  const palmares = $derived.by(() => {
    const m = new Map<string, Row[]>();
    for (const h of d?.honours ?? []) m.set(h.competition as string, [...(m.get(h.competition as string) ?? []), h]);
    return [...m];
  });
  const PLACE = ["tmFirst", "tmSecond", "tmThird"] as const;
  const MEDAL = ["bg-warn-soft text-warn", "bg-surface-2 text-fg", "bg-surface-2 text-muted"];
</script>

{#snippet lines(items: readonly (readonly [string, unknown])[])}
  <dl class="grid grid-cols-[minmax(6rem,auto)_1fr] text-sm">
    {#each items as [k, v] (k)}
      <dt class="border-t border-line/60 py-2.5 pr-4 text-muted [&:nth-child(-n+2)]:border-t-0">{t(k)}</dt>
      <dd class="min-w-0 whitespace-pre-line border-t border-line/60 py-2.5 font-medium [&:nth-child(-n+2)]:border-t-0">{v}</dd>
    {/each}
  </dl>
{/snippet}

<Crumbs />

{#if res.loading && !d}
  <Spinner />
{:else if res.error}
  <ErrorBox message={res.error} />
{:else if !d}
  <NotFound message={t("tmNotFound")} />
{:else}
  <header class="card p-4 sm:p-6">
    <div class="flex items-center gap-4">
      <div class="grid size-16 shrink-0 place-items-center sm:size-24">
        {#if d.team.logo_url}<img class="size-full min-h-0 object-contain" src={d.team.logo_url as string} alt="" />{:else}<Flag code={nt.flag} size={56} />{/if}
      </div>
      <div class="min-w-0">
        <h1 class="text-3xl font-extrabold leading-tight tracking-tight text-balance sm:text-5xl">{nt.name}</h1>
        <p class="mt-1 flex flex-wrap items-center gap-x-3 text-sm text-muted">
          <Flag code={nt.flag} label={nt.name} />
          {#if confederation}<span>{confederation}</span>{/if}
          {#if d.team.nickname}<span>{d.team.nickname}</span>{/if}
        </p>
      </div>
    </div>
    {#if ranks.length}
      <h2 class="mt-4 text-sm font-bold text-muted">{t("tmRanking")}</h2>
      <dl class="mt-1 grid grid-cols-3 gap-2 sm:max-w-xl">
        {#each ranks as [k, value, when] (k)}
          <div class="rounded-xl bg-surface-2 p-3">
            <dt class="text-xs text-muted">{t(k)}</dt>
            <dd class="display text-2xl font-extrabold tabular-nums">{value}</dd>
            {#if when}<dd class="text-xs text-muted">{say(when)}</dd>{/if}
          </div>
        {/each}
      </dl>
    {/if}
  </header>

  {#if tabs.length > 1}
    <div class="sticky top-[calc(var(--head)+env(safe-area-inset-top))] z-20 -mx-4 mt-3 border-b border-line/60 bg-bg/95 px-4 py-2 backdrop-blur lg:top-0 lg:mx-0 lg:px-0">
      <Segmented label={t("tmViews")} idPrefix="ttab" value={tab} onselect={setTab} items={tabs.map((v) => ({ key: v, label: t(TAB_LABEL[v]) }))} />
    </div>
  {/if}

  {#if tab === "overview"}
    <div class="mt-4 grid items-start gap-4 lg:grid-cols-2">
      {#if facts.length}<section class="card p-4 sm:p-5">{@render lines(facts)}</section>{/if}
      <div class="space-y-4">
        {#if d.records.length}
          <section class="card p-4 sm:p-5">
            <h2 class="mb-2 text-lg font-bold">{t("tmTournaments")}</h2>
            <ul class="divide-y divide-line/60 text-sm">
              {#each d.records as r}
                <li class="py-2.5">
                  <p class="flex items-baseline justify-between gap-3"><span class="font-semibold">{say(r.competition)}</span><span class="text-right text-muted tabular-nums">{say(r.appearances)}</span></p>
                  <p class="text-muted">{t("tmBest")} : <span class="text-fg">{say(r.best)}</span></p>
                </li>
              {/each}
            </ul>
          </section>
        {/if}
        {#if feats.length}<section class="card p-4 sm:p-5">{@render lines(feats)}</section>{/if}
      </div>
    </div>
    <div class="mt-4"><WikiButton urls={{ en: wikiUrl("en", title) }} kind="wikiPlayer" /></div>
  {:else if tab === "squad"}
    <p class="mt-4 flex flex-wrap gap-x-4 text-sm text-muted">
      {#if d.team.squad_day}<span>{t("tmAsOf")} {day(d.team.squad_day as string, { day: "numeric", month: "long", year: "numeric" })}</span>{/if}
      <span><strong class="font-semibold tabular-nums text-fg">{d.squad.length}</strong> {t("srcPlayers")}</span>
      {#if meanAge != null}<span><strong class="font-semibold tabular-nums text-fg">{meanAge.toLocaleString(app.lang, { maximumFractionDigits: 1 })}</strong> {t("sqAge")}</span>{/if}
    </p>
    <div class="mt-3 grid items-start gap-4 lg:grid-cols-2">
      {#each POS as pos}
        {@const group = d.squad.filter((r) => (r.position || null) === pos)}
        {#if group.length}
          <section class="card p-4">
            <h2 class="mb-1 flex items-baseline gap-2 border-b border-line/60 pb-2 text-lg font-bold">
              <span class="min-w-0 flex-1">{pos ? t(pos) : t("unknownPos")} <span class="display text-base font-semibold text-muted">{group.length}</span></span>
              <span class="w-10 text-right text-xs font-semibold text-muted">{t("tnCaps")}</span>
              <span class="w-10 text-right text-xs font-semibold text-muted">{t("colGoals")}</span>
            </h2>
            <ul class="divide-y divide-line/40">
              {#each group as r}
                {@const age = ageOf(r.born)}
                <li class="relative flex min-h-14 items-center gap-2 py-2 hover:bg-surface-2">
                  <span class="display w-8 shrink-0 text-right text-xl font-bold">{r.shirt_number ?? ""}</span>
                  <span class="min-w-0 flex-1">
                    <span class="block font-medium leading-tight">{#if r.known}<a class="after:absolute after:inset-0 hover:text-accent hover:underline" href={href("player", enc(r.player_qid as string))}>{r.player_name}</a>{:else}{r.player_name}{/if}{#if r.captain}<span class="ml-1.5 text-xs font-bold text-accent" title={t("tnCaptain")}>C</span>{/if}</span>
                    <span class="block truncate text-sm text-muted">{[age != null ? `${age} ${t("ageYears")}` : "", r.club_name].filter(Boolean).join(", ")}</span>
                  </span>
                  <span class="w-10 shrink-0 text-right font-semibold tabular-nums">{r.caps ?? "-"}</span>
                  <span class="w-10 shrink-0 text-right tabular-nums text-muted">{r.goals ?? "-"}</span>
                </li>
              {/each}
            </ul>
          </section>
        {/if}
      {/each}
    </div>
  {:else if tab === "matches"}
    <dl class="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-6">
      {#each totals as [k, v] (k)}
        <div class="card p-3"><dt class="text-xs text-muted">{t(k)}</dt><dd class="display text-2xl font-extrabold tabular-nums">{v.toLocaleString(app.lang)}</dd></div>
      {/each}
    </dl>
    <ul class="card mt-3 divide-y divide-line/60">
      {#each d.matches.slice(0, shown) as m}
        {@const o = outcome(m)}
        {@const them = nationalTeam(o.opponent)}
        <li class="flex items-center gap-3 px-4 py-3">
          <span class="grid size-7 shrink-0 place-items-center rounded-lg text-xs font-bold {TONE[o.r]}">{t(LETTER[o.r])}</span>
          <span class="min-w-0 flex-1">
            <span class="flex items-center gap-2 font-medium"><Flag code={them.flag} size={18} /><span class="truncate">{them.name}</span></span>
            <span class="block truncate text-xs text-muted">{day(m.day as string)}, {compLabel(m.competition as string)}, {t(o.home ? "ovHome" : "ovAway")}</span>
          </span>
          <span class="shrink-0 text-right">
            <span class="display block text-lg font-bold tabular-nums">{o.gf}-{o.ga}</span>
            {#if m.pen_home != null}<span class="block text-xs text-muted tabular-nums">{t("selPens")} {o.home ? `${m.pen_home}-${m.pen_away}` : `${m.pen_away}-${m.pen_home}`}</span>{/if}
          </span>
        </li>
      {/each}
    </ul>
    {#if shown < d.matches.length}<button type="button" class="btn-ghost mt-3 w-full sm:w-auto" onclick={() => (shown += 50)}>{t("tmMore")}</button>{/if}
    <p class="mt-3 text-xs text-muted">{t("tmMatchNote")}</p>
  {:else}
    <div class="mt-4 grid items-start gap-4 lg:grid-cols-2">
      {#each palmares as [competition, rows] (competition)}
        <section class="card p-4">
          <h2 class="mb-2 font-bold">{say(competition)}</h2>
          <ul class="space-y-2 text-sm">
            {#each rows as h (h.place)}
              <li class="flex items-start gap-2">
                <span class="shrink-0 rounded-md px-2 py-0.5 text-xs font-bold {MEDAL[Number(h.place) - 1]}">{t(PLACE[Number(h.place) - 1])}</span>
                <span class="min-w-0 tabular-nums">{h.years}</span>
              </li>
            {/each}
          </ul>
        </section>
      {/each}
    </div>
  {/if}
{/if}
