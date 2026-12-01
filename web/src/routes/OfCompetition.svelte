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
  const title = $derived(NATIONAL[code]?.[app.lang] ?? (meta.data?.name as string | undefined) ?? code.slice(3));
</script>

<Crumbs trail={[{ label: t("allComps"), to: href("competitions") }]} />
{#if meta.loading && !meta.data}
  <Spinner />
{:else if !meta.data || !meta.data.n}
  <NotFound message={t("compNotFound")} />
{:else}
  <CompHeader {title} logo={(meta.data.logo as string | null) ?? null}>
    {#snippet fallback()}<span class="text-accent"><Icon name={NATIONAL[code]?.icon ?? "list"} size={32} /></span>{/snippet}
    {#snippet sub()}<span>{meta.data!.first}{meta.data!.first !== meta.data!.last ? ` – ${meta.data!.last}` : ""}, {(meta.data!.n as number).toLocaleString(app.lang)} {t("matchesN")}</span>{/snippet}
    {#snippet actions()}
      {#if seasons.length}<SeasonStepper {seasons} value={picked ?? seasons[0]} onselect={(s) => (picked = s)} />{/if}
      {#if meta.data!.wiki}<WikiButton compact urls={{ en: wikiUrl("en", meta.data!.wiki as string) }} kind="wikiPlayer" />{/if}
    {/snippet}
  </CompHeader>
  <Results {code} {national} stepper={false} bind:picked bind:seasonList={seasons} />
  {#if national && seasons.length}<TournamentSquads {code} season={picked ?? seasons[0]} />{/if}
{/if}
