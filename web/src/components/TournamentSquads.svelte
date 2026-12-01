<script lang="ts">
  // Effectifs d'une édition de Coupe du monde ou d'Euro : une sélection à la fois.
  import { app, enc, href, t } from "../lib/app.svelte";
  import { q } from "../lib/db";
  import { resource } from "../lib/resource.svelte";
  import { nationalTeam } from "../lib/format";
  import Flag from "./Flag.svelte";

  let { code, season }: { code: string; season: string } = $props();
  let picked = $state("");
  const teams = resource(async () => {
    const c = code, s = season;
    if (!app.has.tournament_squad) return [] as { team: string; name: string; flag: string | null }[];
    const rows = await q(`SELECT DISTINCT team FROM tournament_squad WHERE competition = ? AND season = ?`, [c, s]);
    return rows.map((r) => ({ team: r.team as string, ...nationalTeam(r.team as string) })).sort((a, b) => a.name.localeCompare(b.name, app.lang));
  });
  const team = $derived(teams.data?.find((x) => x.team === picked) ?? teams.data?.[0]);
  const players = resource(async () => {
    const c = code, s = season, tm = team?.team;
    if (!tm) return [];
    // `known` : seul un joueur présent dans un effectif de club a une fiche.
    return q(`SELECT shirt_number, position, player_name, player_qid, caps, club_name, captain,
                     player_qid IN (SELECT player_qid FROM squad WHERE player_qid IS NOT NULL) AS known
              FROM tournament_squad WHERE competition = ? AND season = ? AND team = ? ORDER BY shirt_number NULLS LAST, player_name`, [c, s, tm]);
  });
</script>

{#if teams.data?.length && team}
  <section class="mt-7 max-w-3xl" aria-labelledby="squads">
    <div class="mb-2 flex flex-wrap items-center justify-between gap-2">
      <h2 id="squads" class="text-xl font-bold">{t("tnSquads")} <span class="font-semibold tabular-nums text-muted">{season}</span></h2>
      <span class="flex items-center gap-2">
        {#if team.flag}<Flag code={team.flag} label={team.name} size={20} />{/if}
        <select class="h-10 rounded-xl border border-line bg-surface px-3 text-sm font-semibold" aria-label={t("tnTeam")} value={team.team} onchange={(e) => (picked = e.currentTarget.value)}>
          {#each teams.data as x (x.team)}<option value={x.team}>{x.name}</option>{/each}
        </select>
      </span>
    </div>
    <ul class="card divide-y divide-line/40 overflow-hidden">
      {#each players.data ?? [] as p (p.player_name)}
        <li class="grid min-h-12 grid-cols-[2rem_2.5rem_minmax(0,1fr)_auto] items-center gap-2 px-4 py-2 text-sm">
          <span class="font-bold tabular-nums">{p.shirt_number ?? "-"}</span>
          <span class="text-xs text-muted">{p.position ? t(p.position as string) : "-"}</span>
          <span class="min-w-0">
            <span class="block truncate font-medium">
              {#if p.known}<a class="no-underline hover:text-accent" href={href("player", enc(p.player_qid as string))}>{p.player_name}</a>{:else}{p.player_name}{/if}{p.captain ? " (c)" : ""}
            </span>
            {#if p.club_name}<span class="block truncate text-xs text-muted">{p.club_name}</span>{/if}
          </span>
          <span class="text-right text-xs tabular-nums text-muted">{p.caps != null ? `${p.caps} ${t("tnCaps")}` : ""}</span>
        </li>
      {/each}
    </ul>
  </section>
{/if}
