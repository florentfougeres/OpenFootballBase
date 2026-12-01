<script lang="ts">
  import NotFound from "../components/NotFound.svelte";
  import { app, countryOf, href, t, type Row } from "../lib/app.svelte";
  import { q } from "../lib/db";
  import { resource } from "../lib/resource.svelte";
  import Crumbs from "../components/Crumbs.svelte";
  import ClubChip from "../components/ClubChip.svelte";
  import CompetitionCard from "../components/CompetitionCard.svelte";
  import Flag from "../components/Flag.svelte";
  import ErrorBox from "../components/ErrorBox.svelte";
  import Spinner from "../components/Spinner.svelte";

  let { code }: { code: string } = $props();
  const c = $derived(countryOf(code));
  const known = $derived(app.countries.has(code));

  const res = resource(async () => {
    const comps = [...app.comps.values()].filter((x) => x.country_code === code).sort((a, b) => a.level - b.level || a.code.localeCompare(b.code));
    const tbl = app.has.competition_club ? "competition_club" : "club_season";       // données anciennes : pas de table de participation
    const latest = await q(`SELECT cs.competition, cs.season, count(*) AS clubs FROM ${tbl} cs
        JOIN (SELECT competition, max(season) AS season FROM ${tbl} GROUP BY competition) m
          ON m.competition = cs.competition AND m.season = cs.season GROUP BY cs.competition, cs.season`);
    const by = Object.fromEntries(latest.map((r) => [r.competition, r]));
    const clubs = [...app.clubs.values()].filter((x) => x.country_code === code)
      .sort((a, b) => (b.wikipedia_count ?? 0) - (a.wikipedia_count ?? 0));
    return { comps: comps.map((x): Row => ({ ...x, latest: by[x.code] })), clubs };
  });
</script>

<Crumbs />
{#if !known}
  <NotFound message={t("countryNotFound")} />
{:else}
  <header class="card flex items-center gap-5 p-6">
    <span class="grid size-20 shrink-0 place-items-center rounded-xl bg-surface-2"><Flag code={c.flag} label={c.name} size={52} /></span>
    <div>
      <h1 class="text-4xl font-extrabold leading-none tracking-tight sm:text-5xl">{c.name}</h1>
    </div>
  </header>

  {#if res.error}
    <ErrorBox message={res.error} />
  {:else if res.loading && !res.data}
    <Spinner />
  {:else if res.data}
    {#if code === "FRA" && app.has.selection_match}
      <a class="card mt-6 flex min-h-16 items-center gap-3 px-4 py-3 no-underline transition hover:bg-surface-2" href={href("selection")}>
        <Flag code="fr" label="France" size={32} />
        <span class="min-w-0 flex-1"><span class="block text-lg font-bold">{t("selTitle")}</span><span class="block text-sm text-muted">{t("selLead")}</span></span>
        <span class="text-muted" aria-hidden="true">›</span>
      </a>
    {/if}
    <h2 class="mt-8 mb-3 text-xl font-bold">{t("competitions")}</h2>
    <ul class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {#each res.data.comps as x (x.code)}
        <li><CompetitionCard code={x.code} countryCode={code} logo={x.logo_url} clubs={x.latest?.clubs} season={x.latest?.season} /></li>
      {/each}
    </ul>
    <h2 class="mt-8 mb-3 text-xl font-bold">{t("topClubs")}</h2>
    <ul class="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      {#each res.data.clubs.slice(0, 48) as club (club.wikipedia_title)}<li><ClubChip {club} /></li>{/each}
    </ul>
  {/if}
{/if}
