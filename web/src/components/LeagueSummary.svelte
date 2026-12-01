<script lang="ts">
  // Onglet Saison d'un championnat : classement (avec la forme), matchs à venir et récents, buteurs seulement s'ils sont complets.
  import { app, enc, href, t, type Row } from "../lib/app.svelte";
  import { q } from "../lib/db";
  import { resource } from "../lib/resource.svelte";
  import { clubName, clubOf } from "../lib/format";
  import FormPills from "./FormPills.svelte";
  import Logo from "./Logo.svelte";

  // `covered` : nombre de clubs liés présents au classement ; la page n'ajoute sa liste de clubs que s'il en manque.
  let { code, season, covered = $bindable(null) }: { code: string; season: string; covered?: number | null } = $props();

  // Championnats à classement simple (3 points la victoire, une seule phase) : ailleurs (play-offs, conférences, coupes) un classement calculé serait faux.
  const SIMPLE = new Set(["FRA-L1", "ENG-PL", "ITA-SA", "ESP-LL", "DEU-BL", "PRT-PL", "NLD-ED", "TUR-SL"]);
  const SHOWN = 6;

  type Line = { key: string; club: string | null; name: string; p: number; w: number; d: number; l: number; gf: number; ga: number; pts: number; form: ("w" | "d" | "l")[] };

  const res = resource(async () => {
    const c = code, s = season;
    if (!SIMPLE.has(c) || !app.has.match) return null;
    const matches = await q(`SELECT match_id, CAST(match_date AS VARCHAR) AS d, kickoff, home_club, away_club, home_name, away_name, ft_home, ft_away
                             FROM match WHERE competition = ? AND season = ? ORDER BY match_date NULLS LAST, kickoff, home_name`, [c, s]);
    const by = new Map<string, Line>();
    const add = (club: string | null, name: string, gf: number, ga: number) => {
      const key = club ?? name;
      const l = by.get(key) ?? { key, club, name, p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0, form: [] };
      l.p++; l.gf += gf; l.ga += ga;
      if (gf > ga) { l.w++; l.pts += 3; l.form.push("w"); } else if (gf === ga) { l.d++; l.pts += 1; l.form.push("d"); } else { l.l++; l.form.push("l"); }
      by.set(key, l);
    };
    const played = matches.filter((m) => m.ft_home != null && m.ft_away != null);
    for (const m of played) {
      add(m.home_club as string | null, m.home_name as string, m.ft_home as number, m.ft_away as number);
      add(m.away_club as string | null, m.away_name as string, m.ft_away as number, m.ft_home as number);
    }
    const table = [...by.values()].sort((x, y) => y.pts - x.pts || y.gf - y.ga - (x.gf - x.ga) || y.gf - x.gf || x.name.localeCompare(y.name));
    const today = new Date().toISOString().slice(0, 10);
    const next = matches.filter((m) => m.ft_home == null && m.d && String(m.d) >= today).slice(0, SHOWN);
    const last = played.slice(-SHOWN).reverse();
    // Un match passé sans score, ou un but sans nom, fausserait le classement des buteurs : on ne l'affiche alors pas.
    let scorers: Row[] = [];
    if (table.length && app.has.match_goal) {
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
    return { table, next, last, scorers };
  });
  $effect(() => { covered = res.loading ? null : (res.data?.table.filter((l) => l.club).length ?? 0); });

  const day = (d: unknown) => new Date(String(d) + "T12:00:00").toLocaleDateString(app.lang, { day: "numeric", month: "short" });
</script>

{#snippet side(club: unknown, name: unknown, won: boolean)}
  <span class="flex min-w-0 items-center gap-2 {won ? 'font-bold' : ''}">
    {#if club}
      {@const c = clubOf(club as string)}
      <Logo club={c} size={18} /><a class="min-w-0 truncate no-underline hover:text-accent" href={href("club", enc(club as string))}>{clubName(c)}</a>
    {:else}<span class="min-w-0 truncate">{name}</span>{/if}
  </span>
{/snippet}

{#snippet fixtures(id: string, title: string, list: Row[])}
  <section aria-labelledby={id}>
    <h2 {id} class="mb-3 text-xl font-bold">{title}</h2>
    <ul class="card divide-y divide-line/40 px-4">
      {#each list as m (m.match_id)}
        <li class="grid min-h-16 grid-cols-[3.25rem_minmax(0,1fr)_auto] items-center gap-3 py-2 text-sm">
          <span class="text-xs tabular-nums text-muted">{m.d ? day(m.d) : "-"}</span>
          <span class="grid min-w-0 gap-1">
            {@render side(m.home_club, m.home_name, m.ft_home != null && Number(m.ft_home) > Number(m.ft_away))}
            {@render side(m.away_club, m.away_name, m.ft_home != null && Number(m.ft_away) > Number(m.ft_home))}
          </span>
          {#if m.ft_home != null}
            <span class="display grid gap-1 text-right text-base font-bold leading-tight tabular-nums"><span>{m.ft_home}</span><span>{m.ft_away}</span></span>
          {:else}
            <span class="text-sm tabular-nums text-muted">{m.kickoff ?? "-"}</span>
          {/if}
        </li>
      {/each}
    </ul>
  </section>
{/snippet}

{#if res.data?.table.length}
  <div class="mt-7 grid grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,3fr)]">
    <section aria-labelledby="lg-table">
      <h2 id="lg-table" class="mb-3 text-xl font-bold">{t("resTable")}</h2>
      <div class="card overflow-x-auto">
        <table class="tbl">
          <thead>
            <tr>
              <th class="w-9 !pr-0">#</th><th>{t("resTeam")}</th><th class="num" title={t("resPlayed")}>{t("resP")}</th>
              <th class="num max-xl:hidden">{t("resW")}</th><th class="num max-xl:hidden">{t("resD")}</th><th class="num max-xl:hidden">{t("resL")}</th>
              <th class="num">{t("resGD")}</th><th class="num">{t("resPts")}</th><th class="max-sm:hidden">{t("resForm")}</th>
            </tr>
          </thead>
          <tbody>
            {#each res.data.table as l, i (l.key)}
              {@const c = l.club ? clubOf(l.club) : null}
              <tr>
                <td class="!pr-0 tabular-nums text-muted">{i + 1}</td>
                <td class="w-full max-w-0 font-medium">
                  {#if c}<a class="flex min-w-0 items-center gap-2 no-underline hover:text-accent" href={href("club", enc(l.club!))}><Logo club={c} size={22} /><span class="line-clamp-2 break-words leading-tight">{clubName(c)}</span></a>
                  {:else}<span class="line-clamp-2 break-words leading-tight">{l.name}</span>{/if}
                </td>
                <td class="num">{l.p}</td>
                <td class="num max-xl:hidden">{l.w}</td><td class="num max-xl:hidden">{l.d}</td><td class="num max-xl:hidden">{l.l}</td>
                <td class="num">{l.gf - l.ga > 0 ? "+" : ""}{l.gf - l.ga}</td>
                <td class="num display text-base font-bold">{l.pts}</td>
                <td class="max-sm:hidden"><FormPills form={l.form} /></td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
      <p class="mt-2 text-xs text-muted">{t("resTableNote")}</p>
    </section>
    <div class="grid min-w-0 gap-6">
      {#if res.data.next.length}{@render fixtures("lg-next", t("lgNext"), res.data.next)}{/if}
      {#if res.data.last.length}{@render fixtures("lg-last", t("lgLast"), res.data.last)}{/if}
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
  </div>
{/if}
