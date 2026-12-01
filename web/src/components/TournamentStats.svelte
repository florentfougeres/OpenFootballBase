<script lang="ts">
  // Chiffres d'une édition de tournoi et meilleurs buteurs (affichés seulement si chaque but a un buteur).
  import { app, t } from "../lib/app.svelte";
  import { q } from "../lib/db";
  import { resource } from "../lib/resource.svelte";
  import { nationalTeam } from "../lib/format";
  import Flag from "./Flag.svelte";
  import Spinner from "./Spinner.svelte";

  let { code, season }: { code: string; season: string } = $props();

  const edition = resource(async () => {
    const c = code, s = season;
    const [tot] = await q(`SELECT count(ft_home) AS played, sum(COALESCE(et_home, ft_home) + COALESCE(et_away, ft_away)) AS goals FROM match WHERE competition = ? AND season = ?`, [c, s]);
    let scorers: Record<string, unknown>[] = [];
    if (app.has.match_goal) {
      const [gap] = await q(`WITH g AS (SELECT match_id, count(*) AS n FROM match_goal GROUP BY match_id)
                             SELECT count(*) AS n FROM match m LEFT JOIN g USING (match_id) WHERE m.competition = ? AND m.season = ? AND m.ft_home IS NOT NULL
                               AND COALESCE(g.n, 0) <> COALESCE(m.et_home, m.ft_home) + COALESCE(m.et_away, m.ft_away)`, [c, s]);
      if (!Number(gap.n)) scorers = await q(`SELECT any_value(g.player_name) AS name, any_value(CASE WHEN g.side = 'home' THEN m.home_name ELSE m.away_name END) AS team, count(*) AS n
          FROM match_goal g JOIN match m ON m.match_id = g.match_id WHERE m.competition = ? AND m.season = ? AND g.kind <> 'own_goal' GROUP BY g.player_name ORDER BY n DESC, name LIMIT 10`, [c, s]);
    }
    return { played: Number(tot.played), goals: Number(tot.goals), scorers };
  });
  const figures = $derived.by((): [string, number][] => {
    const d = edition.data;
    return d?.played ? [[t("matchesN"), d.played], [t("resGoals"), d.goals], [t("resPerMatch"), d.goals / d.played]] : [];
  });
</script>

{#if edition.loading && !edition.data}
  <Spinner />
{:else if edition.data}
  <section class="mt-5" aria-labelledby="res-edition">
    <h2 id="res-edition" class="sr-only">{t("resEdition")} {season}</h2>
    <dl class="card grid grid-cols-3 gap-4 px-4 py-4 sm:px-5">
      {#each figures as [name, value] (name)}
        <div class="flex flex-col-reverse"><dt class="text-sm text-muted">{name}</dt><dd class="display text-3xl font-bold tabular-nums">{value.toLocaleString(app.lang, { maximumFractionDigits: 2 })}</dd></div>
      {/each}
    </dl>
    {#if edition.data.scorers.length}
      <h3 class="mt-6 mb-2 text-xl font-bold">{t("ovScorers")}</h3>
      <ol class="card gap-x-8 px-4 sm:px-5 lg:columns-2">
        {#each edition.data.scorers as p, i (i)}
          {@const nt = nationalTeam(p.team as string)}
          <li class="grid min-h-12 break-inside-avoid grid-cols-[1.5rem_1.5rem_minmax(0,1fr)_auto] items-center gap-3 border-b border-line/40 text-sm last:border-b-0">
            <span class="tabular-nums text-muted">{i + 1}</span>
            {#if nt.flag}<Flag code={nt.flag} label={nt.name} size={18} />{:else}<span></span>{/if}
            <span class="truncate font-medium">{p.name}</span>
            <span class="display text-2xl font-bold tabular-nums">{p.n}</span>
          </li>
        {/each}
      </ol>
    {/if}
    <p class="mt-4 text-xs text-muted">{t("resSource")}</p>
  </section>
{/if}
