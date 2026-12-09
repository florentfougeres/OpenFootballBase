<script lang="ts">
  import NotFound from "../components/NotFound.svelte";
  import { app, countryOf, href, enc, isArea, seasonSlug, startYear, t, type Row } from "../lib/app.svelte";
  import { q } from "../lib/db";
  import { resource } from "../lib/resource.svelte";
  import { YEAR_ONLY, clubName, clubOf, compName } from "../lib/format";
  import Crumbs from "../components/Crumbs.svelte";
  import Flag from "../components/Flag.svelte";
  import FollowButton from "../components/FollowButton.svelte";
  import Logo from "../components/Logo.svelte";
  import CompHeader from "../components/CompHeader.svelte";
  import SeasonStepper from "../components/SeasonStepper.svelte";
  import Spinner from "../components/Spinner.svelte";
  import Trophy from "../components/Trophy.svelte";
    import Badge from "../components/Badge.svelte";
  import LeagueTrends from "../components/LeagueTrends.svelte";
  import LeagueSummary from "../components/LeagueSummary.svelte";
  import LeagueClubs from "../components/LeagueClubs.svelte";
  import Segmented from "../components/Segmented.svelte";

  let { code, slug }: { code: string; slug?: string } = $props();
  import Results from "../components/Results.svelte";
  let resPicked = $state<string | null>(null);
  let resSeasons = $state<string[]>([]);
  let covered = $state<number | null>(null);          // clubs présents dans le classement du championnat (null : pas encore lu)
  // Palmarès par saison : en cartes d'écussons ou en liste, au choix (mémorisé dans le navigateur).
  const VIEW_KEY = "openfootballbase.honoursView";
  let honoursView = $state<"cards" | "list">((() => { try { return localStorage.getItem(VIEW_KEY) === "list" ? "list" : "cards"; } catch { return "cards"; } })());
  const setHonoursView = (v: "cards" | "list") => { honoursView = v; try { localStorage.setItem(VIEW_KEY, v); } catch { /* stockage indisponible */ } };
  let chosen = $state<"season" | "honours" | "results" | "stats" | null>(null);       // l'onglet que la personne a choisi ; sans choix, on arrive sur le premier onglet disponible (la saison)
  const hasMatches = resource(async () => (app.has.match ? ((await q(`SELECT count(*) AS n FROM match WHERE competition = ?`, [code]))[0]?.n as number) > 0 : false));
  const current = $derived(code);                                    // changer de saison ne change pas de compétition : l'onglet choisi reste
  $effect(() => { current; chosen = null; });
  let sub = $state<"standings" | "clubs">("clubs");              // sous-onglet de la saison : classement et résultats, ou clubs en chiffres
  $effect(() => { code; sub = "clubs"; });
  const comp = $derived(app.comps.get(code));
  const country = $derived(countryOf(comp?.country_code));

  const seasons = resource(async () => {
    const rows = await q(`SELECT DISTINCT season FROM ${app.has.competition_club ? "competition_club" : "club_season"} WHERE competition = ? ORDER BY season DESC`, [code]);
    return rows.map((r) => r.season as string);
  });
  const hasSeasons = $derived(!!seasons.data?.length);                 // une coupe nationale n'a ni clubs ni effectifs par saison : seulement son palmarès
  const label = $derived(seasons.data ? seasons.data.find((s) => seasonSlug(s) === slug) ?? seasons.data[0] : undefined);

  const clubs = resource(async () => {
    const lbl = label;
    if (!lbl) return [];
    // Participants : championnat ET coupe (un club de Ligue 1 est aussi en Ligue des champions) ; effectif = celui de son club-saison.
    const rows = app.has.competition_club
      ? await q(`SELECT cc.club, cs.players, cs.known_gap_reason FROM competition_club cc
          LEFT JOIN club_season cs ON cs.club = cc.club AND cs.season = cc.season WHERE cc.competition = ? AND cc.season = ?`, [code, lbl])
      : await q(`SELECT club, players, known_gap_reason FROM club_season WHERE competition = ? AND season = ?`, [code, lbl]);
    return rows.map((r): Row => ({ ...r, c: clubOf(r.club) })).sort((a, b) => clubName(a.c).localeCompare(clubName(b.c)));
  });

  // Palmarès : vainqueur de chaque saison (Wikidata). Les co-vainqueurs donnent plusieurs lignes ; un club est compté une fois par saison.
  const winners = resource(async () => {
    if (!app.has.winner) return [] as Row[];
    const rows = await q(`SELECT season_start, winner_name, winner_qid, club FROM winner WHERE competition = ? ORDER BY season_start DESC, winner_name`, [code]);
    return rows.map((r): Row => ({ ...r, c: r.club ? clubOf(r.club) : null, key: (r.club as string | null) ?? (r.winner_name as string) }));
  });
  // Vues disponibles d'après ce que la compétition a : effectifs par saison, résultats, palmarès. Une coupe sans effectifs arrive directement sur ses résultats.
  const TAB_KEY: Record<string, string> = { season: "seasonTab", results: "resTab", stats: "statsTab", honours: "honours" };
  const continental = $derived(isArea(comp?.country_code));          // pas de classement unique : les résultats d'abord, les clubs engagés ensuite
  const views = $derived.by((): ("season" | "results" | "stats" | "honours")[] => {
    const season = hasSeasons ? ["season" as const] : [], results = hasMatches.data ? ["results" as const] : [];
    const stats = hasSeasons && !continental ? ["stats" as const] : [];
    return [...(continental ? [...results, ...season] : [...season, ...results]), ...stats, ...(winners.data?.length ? ["honours" as const] : [])];
  });
  const tabLabel = (v: string) => t(v === "season" && continental ? "compClubs" : TAB_KEY[v]);
  // Une saison donnée dans l'adresse (lien depuis une fiche club) vaut aussi pour les résultats.
  $effect(() => { if (continental && slug && label && resSeasons.includes(label)) resPicked = label; });
  // Calculé, pas mémorisé : les onglets apparaissent au fil des chargements (les résultats peuvent arriver avant la liste des saisons), et un choix par défaut figé tôt restait sur « Résultats ».
  const view = $derived(chosen && views.includes(chosen) ? chosen : (views[0] ?? "season"));
  const seasonName = (y: number) => (YEAR_ONLY.has(code) ? String(y) : seasons.data?.find((s) => startYear(s) === y) ?? `${y}/${String(y + 1).slice(2)}`);
  // Nom de parrainage et logo de la saison affichée. Le palmarès couvre toutes les saisons : il garde l'identité actuelle.
  const brands = resource(async () => (app.has.competition_brand ? await q(`SELECT code, from_year, to_year, name, logo_url FROM competition_brand WHERE code = ? ORDER BY from_year`, [code]) : []));
  const shownSeason = $derived(view === "results" ? resPicked ?? resSeasons[0] : view === "honours" ? undefined : label);
  const era = $derived.by(() => {
    if (!shownSeason) return undefined;
    const y = startYear(shownSeason);
    return brands.data?.find((b) => b.code === code && (b.from_year as number) <= y && (b.to_year == null || y <= (b.to_year as number)));
  });
  // Période sans logo connu : celui de la première période suivante qui en a un.
  const eraLogo = $derived(era ? brands.data?.find((b) => b.code === code && (b.from_year as number) >= (era.from_year as number) && b.logo_url)?.logo_url : comp?.logo_url);
  /** Année du sacre : « 2025/26 » est gagnée en 2026. */
  const wonIn = (y: number) => (seasonName(y).includes("/") ? y + 1 : y);
  const winnersOfSeason = $derived(label ? (winners.data ?? []).filter((w) => w.season_start === startYear(label)) : []);
  /** Clubs les plus titrés : nombre de saisons gagnées (une seule fois par saison), puis la plus récente. */
  const ranking = $derived.by(() => {
    const by = new Map<string, { key: string; c: Row | null; name: string; years: number[] }>();
    for (const w of winners.data ?? []) {
      const g = by.get(w.key) ?? { key: w.key, c: w.c, name: w.winner_name, years: [] as number[] };
      if (!g.years.includes(w.season_start)) g.years.push(w.season_start);
      by.set(w.key, g);
    }
    return [...by.values()].sort((a, b) => b.years.length - a.years.length || Math.max(...b.years) - Math.max(...a.years));
  });
</script>

<Crumbs trail={comp ? [{ label: country.name, to: href("country", comp.country_code) }] : []} />
{#if !comp}
  <NotFound message={t("compNotFound")} />
{:else}
  <CompHeader title={(era?.name as string | null) ?? compName(code)} logo={(eraLogo ?? null) as string | null}>
    {#snippet fallback()}<Flag code={country.flag} label={country.name} size={36} />{/snippet}
    {#snippet sub()}{#if !isArea(comp.country_code)}<Flag code={country.flag} label={country.name} size={16} />{/if}{#if isArea(comp.country_code)}<span>{country.name}</span>{:else}<a class="link" href={href("country", comp.country_code)}>{country.name}</a>{/if}<span class="-ml-2">{#if !isArea(comp.country_code)}, {comp.level >= 5 ? t("cupKind") : `${t("divisionN")} ${comp.level}`}{/if}</span>{/snippet}
    {#snippet actions()}
      {#if (view === "season" || view === "stats") && seasons.data && label}<SeasonStepper seasons={seasons.data} value={label} onselect={(s) => (location.hash = href("competition", code, seasonSlug(s)))} />
      {:else if view === "results" && resSeasons.length}<SeasonStepper seasons={resSeasons} value={resPicked ?? resSeasons[0]} onselect={(s) => (resPicked = s)} />{/if}
      <FollowButton item={{ kind: "comp", id: code, label: compName(code), sub: country.name, path: `competition/${enc(code)}` }} compact />
    {/snippet}
    {#snippet tabs()}
      <div class="flex" role="tablist" aria-label={t("compView")}>
        {#each views as x (x)}
          <button type="button" role="tab" aria-selected={view === x} onclick={() => (chosen = x)}
            class="min-h-11 border-b-2 px-3.5 text-sm font-semibold transition {view === x ? 'border-accent text-fg' : 'border-transparent text-muted hover:text-fg'}">{tabLabel(x)}</button>
        {/each}
      </div>
    {/snippet}
  </CompHeader>

  {#if seasons.loading && !seasons.data}
    <Spinner />
  {:else}
    {#if seasons.data && label && view === "season"}
    <Segmented class="mt-5" label={t("lgView")} idPrefix="lg" value={sub} onselect={(v) => (sub = v as typeof sub)} items={[{ key: "clubs", label: t("compClubs") }, { key: "standings", label: t("lgStandings") }]} />
    {#if sub === "clubs"}
      {#if clubs.data}<LeagueClubs {code} season={label} clubs={clubs.data} home={isArea(comp.country_code) ? null : country.flag} />{:else}<Spinner />{/if}
    {:else}
    {#if winnersOfSeason.length}
      <p class="mt-6 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl border border-line bg-accent-soft px-4 py-3">
        <span class="flex items-center gap-1.5 text-sm font-semibold text-accent"><Trophy size={18} />{t("honoursWinner")} {label}</span>
        {#each winnersOfSeason as w, i}{#if i}<span class="text-muted" aria-hidden="true">,</span>{/if}
          {#if w.club}<a class="flex items-center gap-2 font-semibold no-underline hover:text-accent" href={href("club", enc(w.club))}><Logo club={w.c} size={22} />{clubName(w.c)}</a>
          {:else}<span class="font-semibold">{w.winner_name}</span>{/if}
        {/each}
      </p>
    {/if}
    <LeagueSummary {code} season={label} bind:covered />
    {#if covered != null && clubs.data && (covered === 0 || covered < clubs.data.length)}
    <h2 class="mt-7 mb-3 text-xl font-bold">{t("clubsOfSeason")} {label}</h2>
      <ul class="card grid grid-cols-1 overflow-hidden sm:grid-cols-2 xl:grid-cols-3">
        {#each clubs.data as r (r.club)}
          <li class="border-b border-line/40">
            <a class="row h-full" href={href("club", enc(r.club), seasonSlug(label))}>
              <Logo club={r.c} size={32} />
              <span class="min-w-0 flex-1 truncate font-semibold">{clubName(r.c)}</span>
              {#if !r.players}<Badge kind="warn">{r.known_gap_reason ? t("gap") : t("unresolved")}</Badge>{/if}
              <span class="shrink-0 text-muted" aria-hidden="true">›</span>
            </a>
          </li>
        {/each}
      </ul>
    {:else if clubs.loading && !clubs.data}
      <Spinner />
    {/if}
    {/if}
    {/if}

    {#if view === "stats" && label}{#key code}<LeagueTrends {code} season={label} />{/key}{/if}

    {#if view === "results"}<Results {code} stepper={false} bind:picked={resPicked} bind:seasonList={resSeasons} />{/if}

    {#if view === "honours" && winners.data?.length}
      <section class="mt-7 grid grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]" aria-label={t("honours")}>
        <div>
          <h2 class="mb-2 flex items-center gap-2 text-xl font-bold"><Trophy size={20} />{t("honoursBest")}</h2>
          <div class="card px-4 py-3">
            <div class="flex items-baseline gap-2 border-b border-line/60 pb-3"><span class="display text-3xl font-extrabold leading-none tabular-nums text-accent">{new Set(winners.data.map((w) => w.season_start)).size}</span><span class="font-semibold">{t("honoursSeasons")}</span></div>
            <ol class="divide-y divide-line/40">
              {#each ranking.slice(0, 10) as g (g.key)}
                <li class="py-3">
                  <details class="group">
                    <summary class="flex cursor-pointer list-none items-center gap-3 [&::-webkit-details-marker]:hidden">
                      <span class="display w-8 text-2xl font-bold tabular-nums">{g.years.length}</span>
                      {#if g.c}<Logo club={g.c} size={32} />{:else}<span class="size-8 shrink-0"></span>{/if}
                      <span class="min-w-0 flex-1">
                        <span class="block font-semibold leading-snug">{#if g.c}<a class="no-underline hover:text-accent" href={href("club", enc(g.key))}>{clubName(g.c)}</a>{:else}{g.name}{/if}</span>
                        <span class="block truncate text-xs tabular-nums text-muted">{[...g.years].sort((a, b) => b - a).slice(0, 4).map(seasonName).join(", ")}{g.years.length > 4 ? " …" : ""}</span>
                      </span>
                      {#if g.years.length > 4}<span class="text-muted transition group-open:rotate-90" aria-hidden="true">›</span>{/if}
                    </summary>
                    {#if g.years.length > 4}<p class="mt-1.5 pl-[3.75rem] text-sm leading-relaxed tabular-nums text-muted">{[...g.years].sort((a, b) => b - a).map(seasonName).join(", ")}</p>{/if}
                  </details>
                </li>
              {/each}
            </ol>
          </div>
        </div>
        <div class="min-w-0">
          <div class="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h2 class="text-xl font-bold">{t("honoursBySeason")}</h2>
            <div class="inline-flex rounded-lg border border-line bg-surface p-0.5" role="group" aria-label={t("viewMode")}>
              {#each [["cards", "honoursCards"], ["list", "listMode"]] as [v, k]}
                <button type="button" class="min-h-9 rounded-md px-3 text-sm font-medium transition {honoursView === v ? 'bg-accent text-accent-fg' : 'text-muted hover:text-fg'}"
                  aria-pressed={honoursView === v} onclick={() => setHonoursView(v as "cards" | "list")}>{t(k)}</button>
              {/each}
            </div>
          </div>
          {#if honoursView === "cards"}
            <!-- Une carte par saison, l'écusson du vainqueur et l'année du sacre ; fond blanc dans les deux thèmes (écussons noirs). -->
            <ul class="grid grid-cols-4 gap-2 sm:grid-cols-6">
              {#each winners.data as w (w.season_start + w.winner_qid)}
                {@const name = w.c ? clubName(w.c) : (w.winner_name as string)}
                <li>
                  <svelte:element this={w.club ? "a" : "div"} href={w.club ? href("club", enc(w.club)) : undefined} title="{seasonName(w.season_start)}, {name}" aria-label="{seasonName(w.season_start)}, {name}"
                    class="grid h-full justify-items-center gap-1.5 rounded-xl border border-line bg-white p-2 text-center no-underline {w.club ? 'transition hover:-translate-y-0.5 hover:border-accent hover:shadow-md motion-reduce:transition-none' : ''}">
                    <span class="grid h-11 place-items-center" aria-hidden="true">
                      {#if w.c}<Logo club={w.c} size={40} />{:else}<span class="line-clamp-2 text-xs font-semibold leading-tight text-black">{name}</span>{/if}
                    </span>
                    <span class="text-xs font-bold tabular-nums text-black" aria-hidden="true">{wonIn(w.season_start)}</span>
                  </svelte:element>
                </li>
              {/each}
            </ul>
          {:else}
            <ul class="card divide-y divide-line/40 overflow-hidden">
              {#each winners.data as w (w.season_start + w.winner_qid)}
                <li class="flex min-h-12 items-center gap-3 px-4 py-2 {winnersOfSeason.includes(w) ? 'font-semibold' : ''}">
                  {#if hasSeasons}<a class="w-16 shrink-0 text-sm tabular-nums text-muted no-underline hover:text-accent" href={href("competition", code, seasonSlug(seasonName(w.season_start)))} onclick={() => (chosen = "season")}>{seasonName(w.season_start)}</a>{:else}<span class="w-16 shrink-0 text-sm tabular-nums text-muted">{seasonName(w.season_start)}</span>{/if}
                  {#if w.c}<Logo club={w.c} size={26} />{:else}<span class="size-[26px] shrink-0"></span>{/if}
                  <span class="min-w-0 flex-1 truncate">{#if w.club}<a class="no-underline hover:text-accent" href={href("club", enc(w.club))}>{clubName(w.c)}</a>{:else}{w.winner_name}{/if}</span>
                </li>
              {/each}
            </ul>
          {/if}
          <p class="mt-2 text-xs text-muted">{t("honoursSource")}</p>
        </div>
      </section>
    {/if}
  {/if}
{/if}
