<script lang="ts">
  import NotFound from "../components/NotFound.svelte";
  // Page d'une compétition « OF:* » (sélections, Sudamericana, championnats du dépôt `world`…) : titre et vue Résultats. La liste est dans Competitions.
  import { app, href, t } from "../lib/app.svelte";
  import { q } from "../lib/db";
  import { resource } from "../lib/resource.svelte";
  import { NATIONAL, isNational } from "../lib/ofcomps";
  import Crumbs from "../components/Crumbs.svelte";
  import Icon from "../components/Icon.svelte";
  import Results from "../components/Results.svelte";
  import Spinner from "../components/Spinner.svelte";
  import WikiButton from "../components/WikiButton.svelte";
  import CompHeader from "../components/CompHeader.svelte";
  import SeasonStepper from "../components/SeasonStepper.svelte";
  import TournamentSquads from "../components/TournamentSquads.svelte";
  import TournamentStats from "../components/TournamentStats.svelte";
  import { wikiUrl } from "../lib/format";

  let { code }: { code: string } = $props();
  let picked = $state<string | null>(null);
  let seasons = $state<string[]>([]);
  const meta = resource(async () => {
    const c = code;
    const named = app.has.match_competition;
    return (await q(`SELECT count(*) AS n, min(m.season) AS first, max(m.season) AS last${named ? ", any_value(c.name) AS name, any_value(c.logo_url) AS logo, any_value(c.wikipedia_title) AS wiki" : ""}
                     FROM match m ${named ? "LEFT JOIN match_competition c ON c.code = m.competition" : ""} WHERE m.competition = ?`, [c]))[0];
  });
  const national = $derived(isNational(code));
  // Résultats, statistiques de l'édition, effectifs : un onglet chacun, d'après ce que l'édition choisie contient.
  type View = "results" | "stats" | "squads";
  let chosen = $state<View>("results");
  const extras = resource(async () => {
    const c = code;
    const stats = (await q(`SELECT DISTINCT season FROM match WHERE competition = ? AND ft_home IS NOT NULL`, [c])).map((r) => r.season as string);
    const squads = app.has.tournament_squad ? (await q(`SELECT DISTINCT season FROM tournament_squad WHERE competition = ?`, [c])).map((r) => r.season as string) : [];
    return { stats, squads };
  });
  const season = $derived(picked ?? seasons[0]);
  // Coupe du monde et Euro : chaque édition a son logo ; à défaut, celui de la compétition.
  const editionLogos = resource(async () => {
    const c = code;
    if (!app.has.tournament_edition) return new Map<string, string>();
    return new Map((await q(`SELECT season, logo_url FROM tournament_edition WHERE competition = ? AND logo_url IS NOT NULL`, [c])).map((r) => [r.season as string, r.logo_url as string]));
  });
  const logo = $derived((season ? editionLogos.data?.get(season) : null) ?? (meta.data?.logo as string | null) ?? null);
  const views = $derived<[View, string][]>(national && season
    ? [["results", "resTab"], ...(extras.data?.stats.includes(season) ? [["stats", "tnStats"] as [View, string]] : []), ...(extras.data?.squads.includes(season) ? [["squads", "tnSquads"] as [View, string]] : [])]
    : []);
  const view = $derived(views.some(([v]) => v === chosen) ? chosen : "results");
  const title = $derived(NATIONAL[code]?.[app.lang] ?? (meta.data?.name as string | undefined) ?? code.slice(3));
</script>

<Crumbs trail={[{ label: t("allComps"), to: href("competitions") }]} />
{#if meta.loading && !meta.data}
  <Spinner />
{:else if !meta.data || !meta.data.n}
  <NotFound message={t("compNotFound")} />
{:else}
  <CompHeader {title} {logo}>
    {#snippet fallback()}<span class="text-accent"><Icon name={NATIONAL[code]?.icon ?? "list"} size={32} /></span>{/snippet}
    {#snippet sub()}<span>{meta.data!.first}{meta.data!.first !== meta.data!.last ? ` – ${meta.data!.last}` : ""}</span>{/snippet}
    {#snippet actions()}
      {#if seasons.length}<SeasonStepper {seasons} value={picked ?? seasons[0]} onselect={(s) => (picked = s)} />{/if}
      {#if meta.data!.wiki}<WikiButton compact urls={{ en: wikiUrl("en", meta.data!.wiki as string) }} kind="wikiPlayer" />{/if}
    {/snippet}
    {#snippet tabs()}
      {#if views.length > 1}
        <div class="flex" role="tablist" aria-label={t("compView")}>
          {#each views as [v, k] (v)}
            <button type="button" role="tab" aria-selected={view === v} onclick={() => (chosen = v)}
              class="min-h-11 border-b-2 px-3.5 text-sm font-semibold transition {view === v ? 'border-accent text-fg' : 'border-transparent text-muted hover:text-fg'}">{t(k)}</button>
          {/each}
        </div>
      {/if}
    {/snippet}
  </CompHeader>
  <!-- Masqués et non démontés : le sélecteur de saison de l'en-tête et la phase choisie restent en place. -->
  <div class:hidden={view !== "results"}><Results {code} {national} stepper={false} bind:picked bind:seasonList={seasons} /></div>
  {#if view === "stats"}<TournamentStats {code} season={season!} />{/if}
  {#if view === "squads"}<TournamentSquads {code} season={season!} />{/if}
{/if}
