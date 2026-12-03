<script lang="ts">
  // Équipe de France depuis 2000 (tables `selection_*`) : matchs, joueurs, listes de rassemblement et bilan.
  import { app, enc, href, t, type Row } from "../lib/app.svelte";
  import { q } from "../lib/db";
  import { resource } from "../lib/resource.svelte";
  import { natLabel } from "../lib/format";
  import CompHeader from "../components/CompHeader.svelte";
  import Crumbs from "../components/Crumbs.svelte";
  import ErrorBox from "../components/ErrorBox.svelte";
  import Flag from "../components/Flag.svelte";
  import NotFound from "../components/NotFound.svelte";
  import Spinner from "../components/Spinner.svelte";

  const TABS = [["matches", "selMatches"], ["players", "selPlayers"], ["callups", "selCallups"], ["record", "selRecord"]] as const;
  type Tab = (typeof TABS)[number][0];
  type Tally = { n: number; w: number; d: number; l: number; gf: number; ga: number };
  type Line = Tally & { key: string; flag?: string | null };
  let tab = $state<Tab>("matches");
  let year = $state("");            // onglet Matchs : vide = la dernière année
  let period = $state("");          // onglet Joueurs : vide = depuis 2000
  let list = $state("");            // onglet Rassemblements : vide = le dernier
  let open = $state("");            // match déplié
  let sort = $state<"caps" | "goals">("caps");
  let search = $state("");

  // `known` : seul un joueur présent dans un effectif de club a une fiche.
  const KNOWN = "player_qid IN (SELECT player_qid FROM squad WHERE player_qid IS NOT NULL) AS known";
  const data = resource(async () => {
    if (!app.has.selection_match) return null;
    const matches = await q(`SELECT *, CAST(match_date AS VARCHAR) AS day FROM selection_match WHERE team = 'FRA' ORDER BY match_date DESC`);
    const goals = await q(`SELECT *, CAST(match_date AS VARCHAR) AS day FROM selection_goal WHERE team = 'FRA' ORDER BY match_date, seq`);
    const players = await q(`SELECT *, CAST(match_date AS VARCHAR) AS day, ${KNOWN} FROM selection_appearance WHERE team = 'FRA' ORDER BY match_date`);
    const callups = await q(`SELECT *, CAST(list_date AS VARCHAR) AS day, ${KNOWN} FROM selection_callup WHERE team = 'FRA' ORDER BY list_date DESC, shirt_number NULLS LAST, player_name`);
    const coaches = app.has.selection_coach
      ? await q(`SELECT *, CAST(start_date AS VARCHAR) AS start, CAST(end_date AS VARCHAR) AS stop, ${app.has.coach ? "coach_qid IN (SELECT coach_qid FROM coach)" : "false"} AS known
                 FROM selection_coach WHERE team = 'FRA' ORDER BY start_date`)
      : [];
    return { matches, goals, players, callups, coaches };
  });
  const d = $derived(data.data);
  const years = $derived([...new Set((d?.matches ?? []).map((m) => (m.day as string).slice(0, 4)))]);
  const shownYear = $derived(year || years[0]);

  const outcome = (m: Row) => (m.goals_for > m.goals_against ? "w" : m.goals_for < m.goals_against ? "l" : "d");
  const TONE = { w: "bg-accent-soft text-accent", d: "bg-surface-2 text-muted", l: "bg-bad-soft text-bad" } as const;
  const LETTER = { w: "selW", d: "selD", l: "selL" } as const;
  const opponent = (m: Row) => (m.opponent_flag ? natLabel(m.opponent_flag as string, m.opponent as string) : (m.opponent as string));
  const date = (day: string, opts: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", year: "numeric" }) =>
    new Date(day + "T00:00:00").toLocaleDateString(app.lang, opts);

  function tally(rows: Row[]): Tally {
    const r = { n: rows.length, w: 0, d: 0, l: 0, gf: 0, ga: 0 };
    for (const m of rows) { r[outcome(m)]++; r.gf += m.goals_for as number; r.ga += m.goals_against as number; }
    return r;
  }
  const total = $derived(tally(d?.matches ?? []));
  // Le sélectionneur en poste un jour donné (les dates de début et de fin comptent).
  const coachAt = (day: string) => d?.coaches.find((c) => c.start <= day && (!c.stop || day <= c.stop));
  const current = $derived(d?.coaches.find((c) => !c.stop));
  const byCoach = $derived.by(() => (d?.coaches ?? []).map((c) => ({ c, ...tally((d?.matches ?? []).filter((m) => coachAt(m.day as string) === c)) })).filter((x) => x.n).reverse());
  const byYear = $derived<Line[]>(years.map((y) => ({ key: y, ...tally(d!.matches.filter((m) => (m.day as string).startsWith(y))) })));
  const byOpponent = $derived.by((): Line[] => {
    const groups = new Map<string, Row[]>();
    for (const m of d?.matches ?? []) groups.set(opponent(m), [...(groups.get(opponent(m)) ?? []), m]);
    return [...groups].map(([key, rows]) => ({ key, flag: rows[0].opponent_flag as string | null, ...tally(rows) })).sort((a, b) => b.n - a.n || a.key.localeCompare(b.key, app.lang));
  });

  const players = $derived.by(() => {
    const out = new Map<string, { key: string; name: string; qid: string | null; known: boolean; caps: number; starts: number; goals: number; first: string; last: string }>();
    const inPeriod = (r: Row) => !period || (r.day as string).startsWith(period);
    for (const p of (d?.players ?? []).filter(inPeriod)) {
      const id = (p.player_qid ?? p.player_title) as string;
      const row = out.get(id) ?? { key: id, name: p.player_name as string, qid: p.player_qid as string | null, known: Boolean(p.known), caps: 0, starts: 0, goals: 0, first: p.day as string, last: p.day as string };
      row.caps++;
      if (p.started) row.starts++;
      row.last = p.day as string;
      out.set(id, row);
    }
    for (const g of (d?.goals ?? []).filter(inPeriod)) {
      if (g.side !== "for" || g.kind === "own_goal") continue;
      const row = out.get((g.player_qid ?? "") as string) ?? [...out.values()].find((x) => x.name === g.player_name);
      if (row) row.goals++;
    }
    const needle = search.trim().toLocaleLowerCase();
    return [...out.values()].filter((p) => !needle || p.name.toLocaleLowerCase().includes(needle))
      .sort((a, b) => b[sort] - a[sort] || b.caps - a.caps || a.name.localeCompare(b.name, app.lang));
  });
  const detailed = $derived((d?.matches ?? []).filter((m) => m.players_source).length);

  const lists = $derived([...new Set((d?.callups ?? []).map((c) => c.day as string))]);
  const shownList = $derived(list || lists[0]);
  // Les matchs du rassemblement : ceux qui se suivent à moins de dix jours à partir de la date de la liste.
  const gathering = $derived.by(() => {
    const out: Row[] = [];
    for (const m of [...(d?.matches ?? [])].reverse()) {
      if ((m.day as string) < shownList) continue;
      const previous = (out.at(-1)?.day as string | undefined) ?? shownList;
      if ((Date.parse(m.day as string) - Date.parse(previous)) / 864e5 >= 10) break;
      out.push(m);
    }
    return out;
  });
  const squad = $derived((d?.callups ?? []).filter((c) => c.day === shownList));
  const POS = ["GK", "DF", "MF", "FW", null] as const;

  const field = "h-11 rounded-xl border border-line bg-surface px-3 text-sm font-semibold";
</script>

{#snippet coach(c: Row)}
  {#if c.known}<a class="font-medium no-underline hover:text-accent hover:underline" href={href("coach", enc(c.coach_qid as string))}>{c.coach_name}</a>{:else}<span class="font-medium">{c.coach_name}</span>{/if}
{/snippet}

{#snippet name(r: Row)}
  {#if r.known && r.player_qid}<a class="font-medium no-underline hover:text-accent hover:underline" href={href("player", enc(r.player_qid as string))}>{r.player_name}</a>{:else}<span class="font-medium">{r.player_name}</span>{/if}
{/snippet}

{#snippet record(rows: Line[], head: string)}
  <div class="card overflow-x-auto">
    <table class="tbl w-full">
      <thead><tr><th class="text-left">{head}</th><th title={t("matchesN")}>{t("selPlayedS")}</th><th title={t("selWins")}>{t("selW")}</th><th title={t("selDraws")}>{t("selD")}</th><th title={t("selLosses")}>{t("selL")}</th><th title={t("selFor")}>{t("selForS")}</th><th title={t("selAgainst")}>{t("selAgainstS")}</th></tr></thead>
      <tbody>
        {#each rows as r (r.key)}
          <tr><th scope="row" class="text-left font-medium"><span class="flex items-center gap-2">{#if r.flag}<Flag code={r.flag} label={r.key} size={18} />{/if}{r.key}</span></th>
            {#each [r.n, r.w, r.d, r.l, r.gf, r.ga] as v, i (i)}<td class="text-center tabular-nums">{v}</td>{/each}</tr>
        {/each}
      </tbody>
    </table>
  </div>
{/snippet}

<Crumbs trail={[{ label: t("allComps"), to: href("competitions") }, { label: t("compNational"), to: href("competitions", "national") }]} />
{#if data.error}
  <ErrorBox message={data.error} />
{:else if data.loading && !d}
  <Spinner />
{:else if !d || !d.matches.length}
  <NotFound message={t("selMissing")} />
{:else}
  <CompHeader title={t("selTitle")}>
    {#snippet fallback()}<Flag code="fr" label="France" size={48} />{/snippet}
    {#snippet sub()}<span>{t("selSince")}</span>{#if current}<span>{t("selCoach")} : {@render coach(current)}</span>{/if}{/snippet}
    {#snippet tabs()}
      <div class="flex overflow-x-auto" role="tablist" aria-label={t("selTitle")}>
        {#each TABS as [v, k] (v)}
          <button type="button" role="tab" aria-selected={tab === v} onclick={() => (tab = v)}
            class="min-h-11 shrink-0 border-b-2 px-2 text-sm sm:px-3.5 font-semibold transition {tab === v ? 'border-accent text-fg' : 'border-transparent text-muted hover:text-fg'}">{t(k)}</button>
        {/each}
      </div>
    {/snippet}
  </CompHeader>

  {#if tab === "matches"}
    {@const rows = d.matches.filter((m) => (m.day as string).startsWith(shownYear))}
    {@const sum = tally(rows)}
    <div class="mt-5 flex flex-wrap items-center justify-between gap-3">
      <select class={field} aria-label={t("selYear")} value={shownYear} onchange={(e) => { year = e.currentTarget.value; open = ""; }}>
        {#each years as y}<option value={y}>{y}</option>{/each}
      </select>
      <p class="flex gap-3 text-sm text-muted">
        <span><strong class="tabular-nums text-fg">{sum.w}</strong> {t("selWins")}</span>
        <span><strong class="tabular-nums text-fg">{sum.d}</strong> {t("selDraws")}</span>
        <span><strong class="tabular-nums text-fg">{sum.l}</strong> {t("selLosses")}</span>
      </p>
    </div>
    <ul class="card mt-3 divide-y divide-line/40 overflow-hidden">
      {#each rows as m (m.day)}
        {@const o = outcome(m)}
        {@const isOpen = open === m.day}
        <li>
          <button type="button" class="grid min-h-16 w-full grid-cols-[2rem_minmax(0,1fr)_auto] items-center gap-3 px-3 py-2 text-left transition hover:bg-surface-2 sm:px-5" aria-expanded={isOpen} onclick={() => (open = isOpen ? "" : (m.day as string))}>
            <span class="grid size-8 place-items-center rounded-lg text-sm font-bold {TONE[o]}">{t(LETTER[o])}</span>
            <span class="min-w-0">
              <span class="flex items-center gap-2 font-semibold">{#if m.opponent_flag}<Flag code={m.opponent_flag as string} label={opponent(m)} size={18} />{/if}{opponent(m)}</span>
              <span class="block text-xs text-muted">{date(m.day as string)}{m.competition ? `, ${m.competition}` : ""}</span>
            </span>
            <span class="text-right">
              <span class="display block text-2xl font-bold tabular-nums">{m.goals_for} – {m.goals_against}</span>
              {#if m.pens_for != null}<span class="block text-xs tabular-nums text-muted">{t("selPens")} {m.pens_for} – {m.pens_against}</span>{/if}
            </span>
          </button>
          {#if isOpen}
            {@const scored = d.goals.filter((g) => g.day === m.day)}
            {@const played = d.players.filter((p) => p.day === m.day)}
            <div class="space-y-3 border-t border-line/40 bg-surface-2/40 px-3 py-3 text-sm sm:px-5">
              {#each ["for", "against"] as side (side)}
                {@const goals = scored.filter((g) => g.side === side)}
                {#if goals.length}
                  <p><span class="eyebrow mr-2">{side === "for" ? "France" : opponent(m)}</span>{goals.map((g) => `${g.player_name}${g.minute ? ` ${g.minute}'` : ""}${g.kind === "penalty" ? ` (${t("selPen")})` : g.kind === "own_goal" ? ` (${t("selOwn")})` : ""}`).join(", ")}</p>
                {/if}
              {/each}
              {#each [{ started: true, label: "selStarters" }, { started: false, label: "selSubs" }, { started: null, label: "selPlayed" }] as part (part.label)}
                {@const group = played.filter((p) => p.started === part.started)}
                {#if group.length}
                  <p class="leading-7"><span class="eyebrow mr-2">{t(part.label)}</span>{#each group as p, i (p.player_title)}{i ? ", " : ""}{@render name(p)}{p.captain ? ` (${t("tnCaptain")})` : ""}{part.started === false && m.players_source === "sheet" && p.minute ? ` ${p.minute}'` : ""}{/each}</p>
                {/if}
              {/each}
              {#if !played.length}<p class="text-muted">{t("selNoPlayers")}</p>{/if}
              {#if coachAt(m.day as string)}<p><span class="eyebrow mr-2">{t("selCoach")}</span>{@render coach(coachAt(m.day as string)!)}</p>{/if}
              {#if m.stadium}<p class="text-xs text-muted">{m.stadium}</p>{/if}
            </div>
          {/if}
        </li>
      {/each}
    </ul>
  {:else if tab === "players"}
    <div class="mt-5 flex flex-wrap items-center gap-2">
      <select class={field} aria-label={t("selYear")} bind:value={period}>
        <option value="">{t("selSince")}</option>
        {#each years as y}<option value={y}>{y}</option>{/each}
      </select>
      <select class={field} aria-label={t("plSort")} bind:value={sort}>
        <option value="caps">{t("selByCaps")}</option>
        <option value="goals">{t("selByGoals")}</option>
      </select>
      <input type="search" class="{field} w-full font-normal sm:w-auto sm:max-w-72 sm:flex-1" placeholder={t("plSearch")} aria-label={t("plSearch")} bind:value={search} />
    </div>
    <p class="mt-3 text-xs text-muted">{t("selCoverage").replace("{n}", String(detailed)).replace("{total}", String(d.matches.length))}</p>
    <div class="card mt-2 overflow-x-auto">
      <table class="tbl w-full">
        <thead><tr><th class="text-left">{t("selPlayer")}</th><th>{t("selCaps")}</th><th>{t("selStarts")}</th><th>{t("resGoals")}</th><th class="max-sm:hidden">{t("selSpan")}</th></tr></thead>
        <tbody>
          {#each players as p (p.key)}
            <tr><th scope="row" class="text-left !text-fg">{@render name({ player_name: p.name, player_qid: p.qid, known: p.known })}</th>
              <td class="text-center tabular-nums">{p.caps}</td><td class="text-center tabular-nums">{p.starts}</td><td class="text-center tabular-nums">{p.goals}</td>
              <td class="text-center tabular-nums text-muted max-sm:hidden">{p.first.slice(0, 4)}{p.first.slice(0, 4) !== p.last.slice(0, 4) ? ` – ${p.last.slice(0, 4)}` : ""}</td></tr>
          {/each}
        </tbody>
      </table>
    </div>
  {:else if tab === "callups"}
    {#if lists.length}
      <div class="mt-5 flex flex-wrap items-center gap-3">
        <select class={field} aria-label={t("selCallups")} value={shownList} onchange={(e) => (list = e.currentTarget.value)}>
          {#each lists as day}<option value={day}>{date(day, { month: "long", year: "numeric", day: "numeric" })}</option>{/each}
        </select>
        <p class="text-sm text-muted"><strong class="tabular-nums text-fg">{squad.length}</strong> {t("srcPlayers")}</p>
      </div>
      {#if gathering.length}
        <ul class="mt-3 flex flex-wrap gap-2">
          {#each gathering as m (m.day)}
            <li class="card flex items-center gap-2 px-3 py-2 text-sm">{#if m.opponent_flag}<Flag code={m.opponent_flag as string} label={opponent(m)} size={18} />{/if}{opponent(m)} <strong class="tabular-nums">{m.goals_for} – {m.goals_against}</strong></li>
          {/each}
        </ul>
      {/if}
      <div class="card mt-3 gap-x-8 p-4 sm:p-5 lg:columns-2">
        {#each POS as pos}
          {@const group = squad.filter((c) => (c.position || null) === pos)}
          {#if group.length}
            <section class="mb-5 break-inside-avoid last:mb-0">
              <h2 class="mb-1 flex items-baseline gap-2 border-b border-line/60 pb-2 text-lg font-bold">{pos ? t(pos) : t("unknownPos")} <span class="display text-base font-semibold text-muted">{group.length}</span></h2>
              <ul class="divide-y divide-line/40">
                {#each group as c (c.player_title)}
                  <li class="grid min-h-12 grid-cols-[2.25rem_minmax(0,1fr)] items-center gap-3 py-1.5">
                    <span class="display text-right text-2xl font-bold tabular-nums">{c.shirt_number ?? "-"}</span>
                    <span class="min-w-0">{@render name(c)}{#if c.club_name}<span class="block truncate text-xs text-muted">{c.club_name}</span>{/if}</span>
                  </li>
                {/each}
              </ul>
            </section>
          {/if}
        {/each}
      </div>
      <p class="mt-3 text-xs text-muted">{t("selCallupNote").replace("{year}", lists.at(-1)!.slice(0, 4))}</p>
    {/if}
  {:else}
    <dl class="card mt-5 grid grid-cols-3 gap-4 px-4 py-4 sm:grid-cols-6 sm:px-5">
      {#each [["matchesN", total.n], ["selWins", total.w], ["selDraws", total.d], ["selLosses", total.l], ["selFor", total.gf], ["selAgainst", total.ga]] as [label, value] (label)}
        <div class="flex flex-col-reverse"><dt class="text-sm text-muted">{t(label as string)}</dt><dd class="display text-3xl font-bold tabular-nums">{value}</dd></div>
      {/each}
    </dl>
    {#if byCoach.length}
      <section class="mt-5">
        <h2 class="mb-2 text-xl font-bold">{t("selByCoach")}</h2>
        <div class="card overflow-x-auto">
          <table class="tbl w-full">
            <thead><tr><th class="text-left">{t("selCoach")}</th><th>{t("selPlayedS")}</th><th title={t("selWins")}>{t("selW")}</th><th title={t("selDraws")}>{t("selD")}</th><th title={t("selLosses")}>{t("selL")}</th><th title={t("selFor")}>{t("selForS")}</th><th title={t("selAgainst")}>{t("selAgainstS")}</th></tr></thead>
            <tbody>
              {#each byCoach as x (x.c.coach_qid + x.c.start)}
                <tr><th scope="row" class="text-left !text-fg">{@render coach(x.c)}<span class="block text-xs font-normal text-muted">{x.c.start.slice(0, 4)} – {x.c.stop ? x.c.stop.slice(0, 4) : ""}</span></th>
                  {#each [x.n, x.w, x.d, x.l, x.gf, x.ga] as v, i (i)}<td class="text-center tabular-nums">{v}</td>{/each}</tr>
              {/each}
            </tbody>
          </table>
        </div>
        <p class="mt-2 text-xs text-muted">{t("selCoachNote")}</p>
      </section>
    {/if}
    <div class="mt-5 grid gap-5 lg:grid-cols-2 lg:items-start">
      <section class="min-w-0"><h2 class="mb-2 text-xl font-bold">{t("selByYear")}</h2>{@render record(byYear, t("selYear"))}</section>
      <section class="min-w-0"><h2 class="mb-2 text-xl font-bold">{t("selByOpponent")}</h2>{@render record(byOpponent, t("selOpponent"))}</section>
    </div>
  {/if}
  <p class="mt-4 text-xs text-muted">{t("selSource")}</p>
{/if}
