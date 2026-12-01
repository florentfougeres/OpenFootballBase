<script lang="ts">
  // Haut de la page d'un championnat : classement calculé sur les matchs, et buteurs seulement s'ils sont complets.
  import { app, enc, href, t } from "../lib/app.svelte";
  import { q } from "../lib/db";
  import { resource } from "../lib/resource.svelte";
  import { clubName, clubOf } from "../lib/format";
  import Logo from "./Logo.svelte";

  let { code, season }: { code: string; season: string } = $props();

  // Championnats à classement simple (3 points la victoire, une seule phase) : ailleurs (play-offs, conférences, coupes) un classement calculé serait faux.
  const SIMPLE = new Set(["FRA-L1", "ENG-PL", "ITA-SA", "ESP-LL", "DEU-BL", "PRT-PL", "NLD-ED", "TUR-SL"]);

  const res = resource(async () => {
    const c = code, s = season;
    if (!SIMPLE.has(c) || !app.has.match) return null;
    const table = await q(`WITH t AS (
          SELECT home_club AS club, home_name AS name, ft_home AS gf, ft_away AS ga FROM match WHERE competition = ? AND season = ? AND ft_home IS NOT NULL
          UNION ALL SELECT away_club, away_name, ft_away, ft_home FROM match WHERE competition = ? AND season = ? AND ft_home IS NOT NULL)
        SELECT any_value(club) AS club, any_value(name) AS name, count(*) AS p, sum(gf - ga) AS diff,
               sum(CASE WHEN gf > ga THEN 3 WHEN gf = ga THEN 1 ELSE 0 END) AS pts
        FROM t GROUP BY COALESCE(club, name) ORDER BY pts DESC, diff DESC, sum(gf) DESC, name`, [c, s, c, s]);
    // Un match passé sans score, ou un but sans nom, fausserait le classement des buteurs : on ne l'affiche alors pas.
    let scorers: Record<string, unknown>[] = [];
    if (table.length && app.has.match_goal) {
      const today = new Date().toISOString().slice(0, 10);
      const [gap] = await q(`WITH ms AS (SELECT match_id, 'home' AS side, ft_home AS goals, match_date FROM match WHERE competition = ? AND season = ?
                                  UNION ALL SELECT match_id, 'away', ft_away, match_date FROM match WHERE competition = ? AND season = ?),
                             g AS (SELECT match_id, side, count(*) AS n FROM match_goal GROUP BY ALL)
                             SELECT count(*) AS n FROM ms LEFT JOIN g USING (match_id, side)
                             WHERE (ms.goals IS NOT NULL OR CAST(ms.match_date AS VARCHAR) < ?) AND (ms.goals IS NULL OR ms.goals <> COALESCE(g.n, 0))`, [c, s, c, s, today]);
      if (!Number(gap.n)) scorers = await q(`SELECT any_value(g.player_name) AS name, any_value(g.player_qid) AS qid,
                 any_value(CASE WHEN g.side = 'home' THEN m.home_club ELSE m.away_club END) AS club, count(*) AS n
          FROM match_goal g JOIN match m ON m.match_id = g.match_id WHERE m.competition = ? AND m.season = ? AND g.kind <> 'own_goal'
          GROUP BY COALESCE(g.player_qid, g.player_name) ORDER BY n DESC, name LIMIT 10`, [c, s]);
    }
    return { table, scorers };
  });
</script>

{#if res.data?.table.length}
  <div class="mt-7 grid grid-cols-[minmax(0,1fr)] items-start gap-6 {res.data.scorers.length ? 'lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]' : 'max-w-3xl'}">
    <section aria-labelledby="lg-table">
      <h2 id="lg-table" class="mb-3 text-xl font-bold">{t("resTable")}</h2>
      <div class="card overflow-x-auto">
        <table class="tbl">
          <thead><tr><th class="w-9 !pr-0">#</th><th>{t("resTeam")}</th><th class="num" title={t("resPlayed")}>{t("resP")}</th><th class="num">{t("resGD")}</th><th class="num">{t("resPts")}</th></tr></thead>
          <tbody>
            {#each res.data.table as l, i (l.club ?? l.name)}
              {@const c = l.club ? clubOf(l.club as string) : null}
              <tr>
                <td class="!pr-0 tabular-nums text-muted">{i + 1}</td>
                <td class="w-full max-w-0 font-medium">
                  {#if c}<a class="flex min-w-0 items-center gap-2 no-underline hover:text-accent" href={href("club", enc(l.club as string))}><Logo club={c} size={22} /><span class="truncate">{clubName(c)}</span></a>
                  {:else}<span class="truncate">{l.name}</span>{/if}
                </td>
                <td class="num">{l.p}</td>
                <td class="num">{Number(l.diff) > 0 ? "+" : ""}{l.diff}</td>
                <td class="num display text-base font-bold">{l.pts}</td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
    </section>
    {#if res.data.scorers.length}
      <section aria-labelledby="lg-scorers">
        <h2 id="lg-scorers" class="mb-3 text-xl font-bold">{t("ovScorers")}</h2>
        <ol class="card divide-y divide-line/40 px-4">
          {#each res.data.scorers as s, i (s.qid ?? s.name)}
            <li class="grid min-h-12 grid-cols-[1.5rem_1.5rem_minmax(0,1fr)_auto] items-center gap-3 text-sm">
              <span class="tabular-nums text-muted">{i + 1}</span>
              {#if s.club}<Logo club={clubOf(s.club as string)} size={22} />{:else}<span></span>{/if}
              {#if s.qid}<a class="min-w-0 truncate font-medium" href={href("player", enc(s.qid as string))}>{s.name}</a>{:else}<span class="min-w-0 truncate font-medium">{s.name}</span>{/if}
              <span class="display text-2xl font-bold tabular-nums">{s.n}</span>
            </li>
          {/each}
        </ol>
      </section>
    {/if}
  </div>
{/if}
