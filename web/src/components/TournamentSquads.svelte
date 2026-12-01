<script lang="ts">
  // Effectifs d'une édition de Coupe du monde ou d'Euro : une sélection à la fois, rangée par poste comme l'effectif d'un club.
  import { app, enc, href, t, type Row } from "../lib/app.svelte";
  import { q } from "../lib/db";
  import { resource } from "../lib/resource.svelte";
  import { nationalTeam } from "../lib/format";
  import Flag from "./Flag.svelte";
  import Spinner from "./Spinner.svelte";

  let { code, season }: { code: string; season: string } = $props();
  let picked = $state("");
  const POS = ["GK", "DF", "MF", "FW", null] as const;

  const teams = resource(async () => {
    const c = code, s = season;
    const rows = await q(`SELECT DISTINCT team FROM tournament_squad WHERE competition = ? AND season = ?`, [c, s]);
    return rows.map((r) => ({ team: r.team as string, ...nationalTeam(r.team as string) })).sort((a, b) => a.name.localeCompare(b.name, app.lang));
  });
  const index = $derived(Math.max(0, teams.data?.findIndex((x) => x.team === picked) ?? 0));
  const team = $derived(teams.data?.[index]);
  const squad = resource(async () => {
    const c = code, s = season, tm = team?.team;
    if (!tm) return { rows: [] as Row[], start: null as string | null };
    // `known` : seul un joueur présent dans un effectif de club a une fiche. L'âge est celui du premier match de l'édition.
    const rows = await q(`SELECT shirt_number, position, player_name, player_qid, CAST(birth_date AS VARCHAR) AS born, caps, club_name, captain,
                                 player_qid IN (SELECT player_qid FROM squad WHERE player_qid IS NOT NULL) AS known
                          FROM tournament_squad WHERE competition = ? AND season = ? AND team = ? ORDER BY shirt_number NULLS LAST, player_name`, [c, s, tm]);
    const [first] = await q(`SELECT CAST(min(match_date) AS VARCHAR) AS d FROM match WHERE competition = ? AND season = ?`, [c, s]);
    return { rows, start: (first?.d as string | null) ?? null };
  });
  const age = (born: unknown) => {
    const start = squad.data?.start;
    if (!born || !start) return null;
    const b = String(born);
    return Number(start.slice(0, 4)) - Number(b.slice(0, 4)) - (start.slice(5) < b.slice(5) ? 1 : 0);
  };
  const stats = $derived.by(() => {
    const rows = squad.data?.rows ?? [];
    const ages = rows.map((r) => age(r.born)).filter((a): a is number => a != null);
    return { n: rows.length, age: ages.length === rows.length && rows.length ? ages.reduce((a, b) => a + b, 0) / ages.length : null };
  });
  const step = (by: number) => (picked = teams.data![index + by].team);
</script>

{#if teams.loading && !teams.data}
  <Spinner />
{:else if team}
  <section class="mt-5" aria-labelledby="squad-team">
    <div class="card flex flex-wrap items-center gap-x-4 gap-y-3 p-4 sm:px-5">
      {#if team.flag}<Flag code={team.flag} label={team.name} size={48} />{/if}
      <div class="min-w-0 flex-1">
        <h2 id="squad-team" class="text-2xl font-extrabold leading-tight">{team.name}</h2>
        <p class="flex flex-wrap gap-x-4 text-sm text-muted">
          <span><strong class="font-semibold tabular-nums text-fg">{stats.n}</strong> {t("srcPlayers")}</span>
          {#if stats.age != null}<span><strong class="font-semibold tabular-nums text-fg">{stats.age.toLocaleString(app.lang, { maximumFractionDigits: 1 })}</strong> {t("sqAge")}</span>{/if}
        </p>
      </div>
      <div class="flex items-center gap-1.5 max-sm:w-full">
        <button type="button" class="grid size-11 shrink-0 place-items-center rounded-xl border border-line bg-surface text-lg transition hover:bg-surface-2 disabled:opacity-30" aria-label={t("tnPrevTeam")} disabled={index === 0} onclick={() => step(-1)}>‹</button>
        <select class="h-11 min-w-0 flex-1 rounded-xl border border-line bg-surface px-3 text-sm font-semibold sm:w-56" aria-label={t("tnTeam")} value={team.team} onchange={(e) => (picked = e.currentTarget.value)}>
          {#each teams.data! as x (x.team)}<option value={x.team}>{x.name}</option>{/each}
        </select>
        <button type="button" class="grid size-11 shrink-0 place-items-center rounded-xl border border-line bg-surface text-lg transition hover:bg-surface-2 disabled:opacity-30" aria-label={t("tnNextTeam")} disabled={index >= teams.data!.length - 1} onclick={() => step(1)}>›</button>
      </div>
    </div>

    <div class="card mt-4 gap-x-8 p-4 sm:p-5 lg:columns-2">
      {#each POS as pos}
        {@const group = (squad.data?.rows ?? []).filter((r) => (r.position || null) === pos)}
        {#if group.length}
          <section class="mb-5 break-inside-avoid last:mb-0">
            <h3 class="mb-1 flex items-baseline gap-2 border-b border-line/60 pb-2 text-lg font-bold">
              {pos ? t(pos) : t("unknownPos")} <span class="display text-base font-semibold text-muted">{group.length}</span>
            </h3>
            <ul class="divide-y divide-line/40">
              {#each group as r (r.player_name)}
                {@const years = age(r.born)}
                <li class="relative grid min-h-14 grid-cols-[2.25rem_minmax(0,1fr)_auto] items-center gap-3 py-2 {r.known ? 'hover:bg-surface-2' : ''}">
                  <span class="display text-right text-2xl font-bold tabular-nums">{r.shirt_number ?? "-"}</span>
                  <span class="min-w-0">
                    <span class="flex flex-wrap items-center gap-x-2">
                      {#if r.known}<a class="font-medium no-underline after:absolute after:inset-0 hover:text-accent hover:underline" href={href("player", enc(r.player_qid as string))}>{r.player_name}</a>{:else}<span class="font-medium">{r.player_name}</span>{/if}
                      {#if r.captain}<span class="badge badge-ok">{t("tnCaptain")}</span>{/if}
                    </span>
                    {#if r.club_name}<span class="block truncate text-xs text-muted">{r.club_name}</span>{/if}
                  </span>
                  <span class="text-right text-xs leading-relaxed tabular-nums text-muted">
                    {#if years != null}<span class="block text-sm">{years} {t("ageYears")}</span>{/if}
                    {#if r.caps != null}<span class="block">{r.caps} {t("tnCaps")}</span>{/if}
                  </span>
                </li>
              {/each}
            </ul>
          </section>
        {/if}
      {/each}
    </div>
  </section>
{/if}
