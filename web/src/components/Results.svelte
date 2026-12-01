<script lang="ts">
  import FormPills from "./FormPills.svelte";
  // Résultats et classement d'une compétition, d'après la table `match` (données ouvertes OpenFootball, CC0).
  import { app, enc, href, t, type Row } from "../lib/app.svelte";
  import { q } from "../lib/db";
  import { resource } from "../lib/resource.svelte";
  import { clubName, clubOf, nationalTeam } from "../lib/format";
  import Flag from "./Flag.svelte";
  import Icon from "./Icon.svelte";
  import Logo from "./Logo.svelte";
  import SeasonStepper from "./SeasonStepper.svelte";
  import Bracket, { type Round } from "./Bracket.svelte";
  import Spinner from "./Spinner.svelte";

  // `picked` et `seasonList` : la page qui porte le choix de saison dans son en-tête les lie, et le sélecteur d'ici disparaît (`stepper={false}`).
  let { code, national = false, stepper = true, picked = $bindable(null), seasonList = $bindable([]) }: { code: string; national?: boolean; stepper?: boolean; picked?: string | null; seasonList?: string[] } = $props();

  const seasons = resource(async () =>
    (await q(`SELECT DISTINCT season FROM match WHERE competition = ? ORDER BY season DESC`, [code])).map((r) => r.season as string));
  let stagePick = $state<string | null>(null);
  let roundPick = $state<string | null>(null);
  let showAll = $state(false);
  let groupPick = $state<string | null>(null);
  let opened = $state<number[]>([]);                  // matchs dépliés dans la vue par poule
  let railEl = $state<HTMLElement | null>(null);
  // Sur petit écran le fil de phases défile : la phase choisie (ou ouverte par défaut) est ramenée au centre.
  $effect(() => {
    stage?.key;
    const on = railEl?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (railEl && on) railEl.scrollTo({ left: on.getBoundingClientRect().left - railEl.getBoundingClientRect().left + railEl.scrollLeft - (railEl.clientWidth - on.offsetWidth) / 2 });
  });
  $effect(() => { code; picked = null; });
  $effect(() => { code; picked; stagePick = null; roundPick = null; showAll = false; });      // autre saison : on revient au point d'arrivée
  $effect(() => { seasonList = seasons.data ?? []; });
  const season = $derived(picked ?? seasons.data?.[0]);

  const matches = resource(async () => {
    const s = season;
    if (!s) return [] as Row[];
    return await q(`SELECT match_id, round, group_name, match_date, kickoff, home_name, away_name, home_club, away_club, ft_home, ft_away, ht_home, ht_away,
                           et_home, et_away, pen_home, pen_away, ground, attendance, referee, result_source
                    FROM match WHERE competition = ? AND season = ? ORDER BY match_date NULLS LAST, kickoff, home_name`, [code, s]);
  });

  /** Tours dans l'ordre du calendrier (première date de chacun). */
  const rounds = $derived.by(() => {
    const seen: string[] = [];
    for (const m of matches.data ?? []) { const r = (m.round as string) ?? "—"; if (!seen.includes(r)) seen.push(r); }
    return seen;
  });

  // Une compétition est un PARCOURS de phases : phase de ligue, groupes, barrages, huitièmes… Chaque tour de la source (« League, Matchday 3 », « Finals, Quarterfinals »)
  // est rattaché à une phase ; une phase est soit un CLASSEMENT (championnat, groupes : beaucoup de matchs par équipe), soit des CONFRONTATIONS (aller-retour, match unique).
  type RoundInfo = { stage: string; no: number | null };
  const parseRound = (r: string): RoundInfo => {
    let m = /^(.+?), Matchday (\d+)$/.exec(r);
    if (m) return { stage: m[1], no: Number(m[2]) };
    if (r === "Matchday") return { stage: "", no: null };          // match de poule sans numéro de journée (le groupe nomme la phase)
    m = /^[▪•]?\s*Matchday (\d+)$/.exec(r) ?? /^(\d+)\. Round$/.exec(r);
    if (m) return { stage: "", no: Number(m[1]) };
    if (/^Group [A-Z0-9]+$/.test(r)) return { stage: "Group", no: null };
    m = /^(?:Finals?|Knockout(?: stage)?|Final stage), (.+)$/.exec(r);
    return { stage: m ? m[1] : r, no: null };
  };
  /** « Round 3 » est aussi le tour d'une coupe : on ne le prend pour une journée que si tous les tours sont ainsi nommés et réunissent à peu près autant de matchs. */
  const allLeagueRounds = (names: string[]) => {
    if (names.length < 4 || names.length !== rounds.length || !names.every((r) => /^Round \d+$/.test(r))) return false;
    const size = names.map((r) => (matches.data ?? []).filter((m) => m.round === r).length);
    return Math.min(...size) >= 0.6 * Math.max(...size);
  };
  const info = $derived.by(() => {
    const league = allLeagueRounds(rounds);
    return new Map(rounds.map((r): [string, RoundInfo] => [r, league ? { stage: "", no: Number(r.slice(6)) } : parseRound(r)]));
  });
  type Stage = { key: string; rounds: string[]; matches: Row[]; table: boolean };
  const teamKey = (club: string | null, name: string) => club ?? name;
  /** Un classement quand chaque équipe joue en moyenne au moins 3 matchs dans la phase ; sinon des confrontations (2 pour un aller-retour, 1 pour une finale). */
  const isTable = (ms: Row[]) => {
    const teams = new Set<string>();
    for (const m of ms) { teams.add(teamKey(m.home_club, m.home_name)); teams.add(teamKey(m.away_club, m.away_name)); }
    return teams.size > 0 && (2 * ms.length) / teams.size >= 3;
  };
  const stages = $derived.by(() => {
    const by = new Map<string, Stage>();
    for (const m of matches.data ?? []) {
      const r = (m.round as string) ?? "—";
      const key = (info.get(r)?.stage ?? r) || (m.group_name ? "Group" : "");
      const s = by.get(key) ?? { key, rounds: [], matches: [], table: false };
      if (!s.rounds.includes(r)) s.rounds.push(r);
      s.matches.push(m);
      by.set(key, s);
    }
    for (const s of by.values()) s.table = isTable(s.matches);
    return [...by.values()];
  });
  const STAGE_NAMES: [RegExp, string][] = [[/^league$/i, "stLeague"], [/^group( stage)?$/i, "stGroup"], [/^play-?offs?$/i, "stPlayoffs"], [/^knockout (round|phase) play-?offs?$/i, "stKoPlayoffs"], [/^round of 32$/i, "stR32"], [/^round of 16$/i, "stR16"], [/third.place|3rd/i, "stThird"], [/^preliminary/i, "stPrelim"], [/^qualifying/i, "stQualif"],
    [/^quarter-?finals?$/i, "stQF"], [/^semi-?finals?$/i, "stSF"], [/^final$/i, "stFinal"]];
  /** Tours numérotés des coupes : « Third round », « Third round proper », « Round 7 ». */
  const ORDINALS = ["first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth"];
  const stageLabel = (key: string) => {
    const hit = STAGE_NAMES.find(([re]) => re.test(key));
    if (hit) return t(hit[1]);
    const nth = /^(\w+) round/i.exec(key), num = /^round (\d+)$/i.exec(key);
    const n = nth ? ORDINALS.indexOf(nth[1].toLowerCase()) + 1 : Number(num?.[1] ?? 0);
    return n ? `${t("stRound")} ${n}` : key;
  };

  /** Par défaut : la dernière phase dont un match est joué (sinon la première). */
  const stage = $derived.by(() => {
    const found = stagePick && stages.find((s) => s.key === stagePick);
    if (found) return found;
    let last = stages[0];
    for (const s of stages) if (s.matches.some((m) => m.ft_home != null)) last = s;
    return last;
  });
  const played = (s: Stage) => s.matches.some((m) => m.ft_home != null);

  /** Les poules : les équipes qui se rencontrent forment des ensembles disjoints (la source n'en donne pas toujours le nom). Un championnat est un seul groupe. */
  const groups = $derived.by(() => {
    if (!stage?.table) return [] as { title: string; short: string; matches: Row[] }[];
    const parent = new Map<string, string>();
    const find = (x: string): string => { let r = x; while ((parent.get(r) ?? r) !== r) r = parent.get(r)!; parent.set(x, r); return r; };
    for (const m of stage.matches) {
      const h = teamKey(m.home_club, m.home_name), a = teamKey(m.away_club, m.away_name);
      if (!parent.has(h)) parent.set(h, h);
      if (!parent.has(a)) parent.set(a, a);
      parent.set(find(h), find(a));
    }
    const by = new Map<string, Row[]>();
    for (const m of stage.matches) { const root = find(teamKey(m.home_club, m.home_name)); by.set(root, [...(by.get(root) ?? []), m]); }
    const many = by.size > 1;
    return [...by.values()].map((ms, i) => {
      const name = (ms.find((m) => m.group_name)?.group_name as string | undefined)?.replace(/^Group /, "") ?? String(i + 1);
      return { title: many ? `${t("resGroup")} ${name}` : "", short: name, matches: ms };
    }).sort((x, y) => x.short.localeCompare(y.short, undefined, { numeric: true }));
  });
  // Plusieurs poules : on en regarde une à la fois, son classement et ses matchs.
  const grouped = $derived(groups.length > 1);
  const group = $derived(grouped ? (groups.find((g) => g.short === groupPick) ?? groups[0]) : null);

  // Dans une phase en classement, des journées numérotées se parcourent avec le sélecteur (8 journées, pas tous les tours de la coupe).
  const stageRounds = $derived((stage?.rounds ?? []).filter((r) => info.get(r)?.no != null));
  const stepped = $derived(!national && !grouped && Boolean(stage?.table) && stageRounds.length > 1);       // en tournoi, les « journées » ne sont que des dates
  const round = $derived.by(() => {
    if (!stepped) return null;
    if (roundPick && stageRounds.includes(roundPick)) return roundPick;
    let last = stageRounds[0];
    for (const m of stage?.matches ?? []) if (m.ft_home != null && stageRounds.includes(m.round as string)) last = m.round as string;
    return last;
  });
  const roundIdx = $derived(round ? stageRounds.indexOf(round) : -1);
  const upto = $derived(round ? (info.get(round)?.no ?? Infinity) : Infinity);
  const roundLabel = (r: string) => `${t("resRound")} ${info.get(r)?.no ?? r}`;
  const LIST_CAP = 60;
  const shown = $derived.by(() => {
    if (!stage?.table) return [] as Row[];
    if (group) return group.matches;
    const all = stepped ? stage.matches.filter((m) => m.round === round) : stage.matches;
    return showAll || all.length <= LIST_CAP ? all : all.slice(-LIST_CAP);
  });
  const hiddenCount = $derived(stage?.table && !stepped && !grouped ? stage.matches.length - shown.length : 0);
  /** Les matchs affichés regroupés par jour (le calendrier se lit par jour). */
  const days = $derived.by(() => {
    const by = new Map<string, Row[]>();
    for (const m of shown) { const k = (m.match_date as string | null) ?? ""; by.set(k, [...(by.get(k) ?? []), m]); }
    return [...by.entries()].map(([day, items]) => ({ day, items }));
  });

  const singleLegs = $derived(Boolean(stage && !stage.table) && new Set(stage!.matches.map((m) => [teamKey(m.home_club, m.home_name), teamKey(m.away_club, m.away_name)].sort().join("|"))).size === stage!.matches.length);
  const listed = $derived(stage && singleLegs ? stage.matches : shown);

  // Buteurs des matchs affichés, quand la source les donne.
  const goals = resource(async () => {
    const ids = listed.map((m) => Number(m.match_id)).filter(Number.isFinite);
    if (!ids.length || !app.has.match_goal) return new Map<number, Row[]>();
    const rows = await q(`SELECT match_id, side, player_name, minute, kind FROM match_goal WHERE match_id IN (${ids.join(",")}) ORDER BY match_id, seq`);
    const by = new Map<number, Row[]>();
    for (const r of rows) by.set(r.match_id as number, [...(by.get(r.match_id as number) ?? []), r]);
    return by;
  });
  // Feuilles de match des matchs affichés : compositions et cartons, quand la source les donne.
  const sheets = resource(async () => {
    const ids = listed.map((m) => Number(m.match_id)).filter(Number.isFinite);
    const by = new Map<number, { lineup: Row[]; cards: Row[] }>();
    const at = (id: number) => by.get(id) ?? by.set(id, { lineup: [], cards: [] }).get(id)!;
    if (!ids.length) return by;
    if (app.has.match_lineup) for (const r of await q(`SELECT match_id, side, player_name, role, minute, captain FROM match_lineup WHERE match_id IN (${ids.join(",")}) ORDER BY match_id, seq`)) at(r.match_id as number).lineup.push(r);
    if (app.has.match_card) for (const r of await q(`SELECT match_id, side, player_name, minute, kind FROM match_card WHERE match_id IN (${ids.join(",")}) ORDER BY match_id, seq`)) at(r.match_id as number).cards.push(r);
    return by;
  });
  // Tournoi : chiffres de l'édition et meilleurs buteurs (affichés seulement si chaque but a un buteur).
  const edition = resource(async () => {
    const s = season;
    if (!national || !s || !app.has.match_goal) return null;
    const [tot] = await q(`SELECT count(ft_home) AS played, sum(COALESCE(et_home, ft_home) + COALESCE(et_away, ft_away)) AS goals, sum(attendance) AS crowd, count(attendance) AS counted
                           FROM match WHERE competition = ? AND season = ?`, [code, s]);
    const [gap] = await q(`WITH g AS (SELECT match_id, count(*) AS n FROM match_goal GROUP BY match_id)
                           SELECT count(*) AS n FROM match m LEFT JOIN g USING (match_id) WHERE m.competition = ? AND m.season = ? AND m.ft_home IS NOT NULL
                             AND COALESCE(g.n, 0) <> COALESCE(m.et_home, m.ft_home) + COALESCE(m.et_away, m.ft_away)`, [code, s]);
    const scorers = Number(gap.n) ? [] : await q(`SELECT any_value(g.player_name) AS name, any_value(CASE WHEN g.side = 'home' THEN m.home_name ELSE m.away_name END) AS team, count(*) AS n
        FROM match_goal g JOIN match m ON m.match_id = g.match_id WHERE m.competition = ? AND m.season = ? AND g.kind <> 'own_goal' GROUP BY g.player_name ORDER BY n DESC, name LIMIT 10`, [code, s]);
    return { played: Number(tot.played), goals: Number(tot.goals), crowd: Number(tot.crowd), counted: Number(tot.counted), scorers };
  });
  /** « MOHAMED SALAH » et « Hugo EKITIKE » : la source écrit la casse comme elle veut. */
  const nice = (n: string) => n.split(" ").map((w) => (w.length > 1 && w === w.toUpperCase() ? w[0] + w.slice(1).toLowerCase() : w)).join(" ");
  const scorers = (id: number, side: string) => (goals.data?.get(id) ?? []).filter((g) => g.side === side)
    .map((g) => `${nice(g.player_name as string)} ${g.minute ?? ""}'${g.kind === "penalty" ? ` (${t("resPenAbbr")})` : g.kind === "own_goal" ? ` (${t("resOgAbbr")})` : ""}`);

  type Line = { key: string; club: string | null; name: string; p: number; w: number; d: number; l: number; gf: number; ga: number; pts: number; form: ("w" | "d" | "l")[] };
  const tables = $derived.by(() => (group ? [group] : groups).map((g) => {
    const by = new Map<string, Line>();
    for (const m of g.matches) {                                        // dans l'ordre du calendrier : la forme est donc la fin de la liste
      if (m.ft_home == null || (info.get((m.round as string) ?? "—")?.no ?? 0) > upto) continue;
      const add = (club: string | null, name: string, gf: number, ga: number) => {
        const key = teamKey(club, name);
        const l = by.get(key) ?? { key, club, name, p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0, form: [] };
        l.p++; l.gf += gf; l.ga += ga;
        if (gf > ga) { l.w++; l.pts += 3; l.form.push("w"); } else if (gf === ga) { l.d++; l.pts += 1; l.form.push("d"); } else { l.l++; l.form.push("l"); }
        by.set(key, l);
      };
      add(m.home_club, m.home_name, m.ft_home, m.ft_away);
      add(m.away_club, m.away_name, m.ft_away, m.ft_home);
    }
    return { title: g.title, lines: [...by.values()].sort((x, y) => y.pts - x.pts || y.gf - y.ga - (x.gf - x.ga) || y.gf - x.gf || x.name.localeCompare(y.name)) };
  }).filter((g) => g.lines.length));

  // Phase à élimination : les matchs d'une même paire d'équipes forment une confrontation (aller, retour), avec le score cumulé.
  type Side = { club: string | null; name: string; key: string };
  type Tie = { id: string; a: Side; b: Side; legs: Row[]; played: number; ga: number; gb: number; winner: "a" | "b" | null; note: string; pa: number | null; pb: number | null };
  const buildTies = (ms: Row[]) => {
    const by = new Map<string, Tie>();
    for (const m of ms) {
      const h = teamKey(m.home_club, m.home_name), a = teamKey(m.away_club, m.away_name);
      const id = [h, a].sort().join("|");
      const tie: Tie = by.get(id) ?? { id, a: { club: m.home_club, name: m.home_name, key: h }, b: { club: m.away_club, name: m.away_name, key: a }, legs: [], played: 0, ga: 0, gb: 0, winner: null, note: "", pa: null, pb: null };
      tie.legs.push(m);
      by.set(id, tie);
    }
    for (const tie of by.values()) {
      const score = (m: Row) => { const flip = teamKey(m.home_club, m.home_name) !== tie.a.key; const h = m.et_home ?? m.ft_home, aw = m.et_away ?? m.ft_away; return flip ? [aw, h] : [h, aw]; };
      const done = tie.legs.filter((m) => m.ft_home != null);
      tie.played = done.length;
      for (const m of done) { const [x, y] = score(m); tie.ga += x; tie.gb += y; }
      let pens = "";
      const last = [...done].reverse().find((m) => m.pen_home != null);
      if (last) { const flip = teamKey(last.home_club, last.home_name) !== tie.a.key; const [x, y] = flip ? [last.pen_away, last.pen_home] : [last.pen_home, last.pen_away]; pens = `${t("resPens")} ${x}–${y}`; tie.pa = x; tie.pb = y; if (tie.played === tie.legs.length) tie.winner = x > y ? "a" : y > x ? "b" : null; }
      if (!tie.winner && tie.played === tie.legs.length) tie.winner = tie.ga > tie.gb ? "a" : tie.gb > tie.ga ? "b" : null;
      const legScores = tie.legs.map((m) => (m.ft_home == null ? "–" : score(m).join("–")));
      const legs = tie.legs.length === 1 ? "" : tie.legs.length === 2 ? `${t("resLeg1")} ${legScores[0]}, ${t("resLeg2")} ${legScores[1]}` : legScores.join(", ");
      tie.note = [legs, pens].filter(Boolean).join(", ");
    }
    return [...by.values()];
  };
  const ties = $derived(!stage || stage.table ? ([] as Tie[]) : buildTies(stage.matches));

  // Tableau de la phase finale (coupes) : les tours à élimination directe, du plus large à la finale ; la petite finale à part.
  const KNOCKOUT = [/^round of 64$/i, /^round of 32$/i, /^round of 16$/i, /^quarter-?finals?$/i, /^semi-?finals?$/i, /^final$/i];
  const BRACKET = "__bracket";
  const knockout = $derived.by(() => {
    const rank = (key: string) => KNOCKOUT.findIndex((re) => re.test(key));
    return stages.filter((s) => !s.table && rank(s.key) >= 0).sort((a, b) => rank(a.key) - rank(b.key));
  });
  const rounds32 = $derived<Round[]>(knockout.length >= 2 ? knockout.map((s) => ({ key: s.key, label: stageLabel(s.key), ties: buildTies(s.matches) })) : []);
  const third = $derived.by(() => { const s = stages.find((x) => /third.place|3rd/i.test(x.key)); return s ? buildTies(s.matches)[0] ?? null : null; });
  // On arrive sur le tableau dès que la phase finale est commencée ; un onglet choisi reprend la main.
  const onBracket = $derived(rounds32.length > 0 && (stagePick === BRACKET || (!stagePick && knockout.some(played))));
  const shortDate = (d: unknown) => (d ? new Date(String(d)).toLocaleDateString(app.lang, { day: "numeric", month: "short" }) : "–");

  const extra = (m: Row) => [
    m.et_home != null ? `${t("resExtra")} ${m.et_home}–${m.et_away}` : "",
    m.pen_home != null ? `${t("resPens")} ${m.pen_home}–${m.pen_away}` : "",
    m.ht_home != null ? `${t("resHalf")} ${m.ht_home}–${m.ht_away}` : ""].filter(Boolean).join(", ");
  const dayLabel = (d: string) => (d ? new Date(d).toLocaleDateString(app.lang, { weekday: "long", day: "numeric", month: "long", year: "numeric" }) : t("resNoDate"));
  const won = (m: Row, side: "home" | "away") => m.ft_home != null && (side === "home" ? m.ft_home > m.ft_away : m.ft_away > m.ft_home);
</script>

{#snippet team(club: string | null, name: string, size = 22, flip = false)}
  {#if club}
    <a class="flex min-w-0 items-center gap-2.5 no-underline hover:text-accent {flip ? 'flex-row-reverse text-right' : ''}" href={href("club", enc(club))}><Logo club={clubOf(club)} size={size} /><span class="line-clamp-2 break-words leading-tight">{clubName(clubOf(club))}</span></a>
  {:else if national}
    {@const nt = nationalTeam(name)}
    <span class="flex min-w-0 items-center gap-2.5 {flip ? 'flex-row-reverse text-right' : ''}"><Flag code={nt.flag} label={nt.name} size={size - 2} /><span class="line-clamp-2 break-words leading-tight">{nt.name}</span></span>
  {:else}
    <span class="flex min-w-0 items-center gap-2.5 {flip ? 'flex-row-reverse text-right' : ''}"><span class="grid shrink-0 place-items-center rounded-md bg-surface-2 text-[0.6875rem] font-bold text-muted" style="width:{size}px;height:{size}px" aria-hidden="true">{name.slice(0, 2).toUpperCase()}</span><span class="line-clamp-2 break-words leading-tight">{name}</span></span>
  {/if}
{/snippet}

{#snippet standing(table: Line[])}
  <div class="card overflow-x-auto">
    <table class="tbl">
      <thead>
        <tr>
          <th class="w-9 !pr-0">#</th><th>{t("resTeam")}</th>
          <th class="num" title={t("resPlayed")}>{t("resP")}</th>
          <th class="num max-sm:hidden">{t("resW")}</th><th class="num max-sm:hidden">{t("resD")}</th><th class="num max-sm:hidden">{t("resL")}</th>
          <th class="num max-md:hidden">{t("resGF")}</th><th class="num max-md:hidden">{t("resGA")}</th>
          <th class="num">{t("resGD")}</th><th class="num">{t("resPts")}</th>
          <th class="max-sm:hidden">{t("resForm")}</th>
        </tr>
      </thead>
      <tbody>
        {#each table as l, i (l.key)}
          <tr>
            <td class="!pr-0 tabular-nums"><span class="inline-grid size-6 place-items-center rounded-md text-xs font-bold {i === 0 ? 'bg-accent text-accent-fg' : 'text-muted'}">{i + 1}</span></td>
            <td class="w-full max-w-0 font-medium sm:w-auto sm:max-w-[13rem]">{@render team(l.club, l.name)}</td>
            <td class="num">{l.p}</td>
            <td class="num max-sm:hidden">{l.w}</td><td class="num max-sm:hidden">{l.d}</td><td class="num max-sm:hidden">{l.l}</td>
            <td class="num max-md:hidden">{l.gf}</td><td class="num max-md:hidden">{l.ga}</td>
            <td class="num">{l.gf - l.ga > 0 ? "+" : ""}{l.gf - l.ga}</td>
            <td class="num display text-base font-bold">{l.pts}</td>
            <td class="max-sm:hidden">
              <FormPills form={l.form} />
            </td>
          </tr>
        {/each}
      </tbody>
    </table>
  </div>
{/snippet}

{#snippet roundNav()}
  <div class="inline-flex items-center rounded-lg border border-line bg-surface p-0.5">
    <button type="button" class="grid size-8 place-items-center rounded-md text-lg text-muted transition hover:text-fg disabled:opacity-30" aria-label={t("resPrev")}
      disabled={roundIdx <= 0} onclick={() => (roundPick = stageRounds[roundIdx - 1])}>‹</button>
    <select class="max-w-[11rem] cursor-pointer appearance-none bg-transparent px-2 text-center text-sm font-semibold" aria-label={t("resRound")} value={round ?? ""} onchange={(e) => (roundPick = e.currentTarget.value)}>
      {#each stageRounds as r}<option value={r}>{roundLabel(r)}</option>{/each}
    </select>
    <button type="button" class="grid size-8 place-items-center rounded-md text-lg text-muted transition hover:text-fg disabled:opacity-30" aria-label={t("resNext")}
      disabled={roundIdx >= stageRounds.length - 1} onclick={() => (roundPick = stageRounds[roundIdx + 1])}>›</button>
  </div>
{/snippet}

{#snippet goalList(home: string[], away: string[])}
    {#if home.length || away.length}
      <div class="mt-1.5 grid grid-cols-[minmax(0,1fr)_3.75rem_minmax(0,1fr)] gap-x-2 text-xs leading-relaxed text-muted">
        <ul class="text-right">{#each home as g}<li>{g}</li>{/each}</ul>
        <span class="flex justify-center pt-0.5"><Icon name="ball" size={12} /></span>
        <ul>{#each away as g}<li>{g}</li>{/each}</ul>
      </div>
    {/if}
{/snippet}

{#snippet sheetBody(m: Row, sheet: { lineup: Row[]; cards: Row[] } | undefined)}
        <p class="text-center text-muted">{[m.ground, m.attendance ? `${Number(m.attendance).toLocaleString(app.lang)} ${t("resSpectators")}` : "", m.referee ? `${t("resReferee")} ${m.referee}` : ""].filter(Boolean).join(", ")}</p>
        {#if sheet?.lineup.length}
          <div class="mt-2 grid grid-cols-2 gap-x-4">
            {#each ["home", "away"] as side (side)}
              <ul class="space-y-0.5 {side === 'home' ? 'text-right' : ''}">
                {#each sheet.lineup.filter((p) => p.side === side) as p, i (i)}
                  <li class={p.role === "sub" ? "text-muted" : ""}>{p.player_name}{p.captain ? " (c)" : ""}{p.minute ? ` ${p.role === "sub" ? "↑" : "↓"}${p.minute}'` : ""}</li>
                {/each}
              </ul>
            {/each}
          </div>
        {/if}
        {#if sheet?.cards.length}
          <div class="mt-2 grid grid-cols-2 gap-x-4">
            {#each ["home", "away"] as side (side)}
              <ul class="space-y-0.5 {side === 'home' ? 'text-right' : ''}">
                {#each sheet.cards.filter((c) => c.side === side) as c, i (i)}
                  <li><span class="inline-block h-3 w-2 rounded-[2px] align-[-1px] {c.kind === 'red' ? 'bg-red-600' : 'bg-yellow-400'}" role="img" aria-label={t(c.kind === "red" ? "resRed" : "resYellow")}></span> {c.player_name} {c.minute ? `${c.minute}'` : ""}</li>
                {/each}
              </ul>
            {/each}
          </div>
        {/if}
{/snippet}

<!-- `compact` : une ligne par match, buteurs et feuille de match dépliés à la demande. -->
{#snippet matchRow(m: Row, compact = false)}
  {@const id = m.match_id as number}
  {@const home = scorers(id, "home")}
  {@const away = scorers(id, "away")}
  {@const sheet = sheets.data?.get(id)}
  {@const hasSheet = Boolean(sheet || m.attendance || m.ground)}
  {@const more = compact && Boolean(home.length || away.length || extra(m) || hasSheet)}
  {@const open = opened.includes(id)}
  <li class={compact ? "py-1.5" : "py-3"}>
    <div class="flex items-center">
      <div class="grid min-h-9 min-w-0 flex-1 grid-cols-[minmax(0,1fr)_3.75rem_minmax(0,1fr)] items-center gap-x-2 text-sm">
        <span class="flex min-w-0 justify-end {won(m, 'home') ? 'font-bold' : ''}">{@render team(m.home_club, m.home_name, 22, true)}</span>
        {#if m.ft_home != null}
          <span class="display text-center text-lg font-extrabold tabular-nums">{m.ft_home} - {m.ft_away}</span>
        {:else}
          <span class="text-center text-sm font-semibold tabular-nums text-muted">{m.kickoff ?? "-"}</span>
        {/if}
        <span class="flex min-w-0 {won(m, 'away') ? 'font-bold' : ''}">{@render team(m.away_club, m.away_name)}</span>
      </div>
      {#if more}
        <button type="button" class="grid h-9 w-7 shrink-0 place-items-center rounded-lg text-lg text-muted transition hover:bg-surface-2 hover:text-fg" aria-expanded={open} aria-label={t("resSheet")}
          onclick={() => (opened = open ? opened.filter((x) => x !== id) : [...opened, id])}><span class="transition-transform motion-reduce:transition-none {open ? '-rotate-90' : 'rotate-90'}" aria-hidden="true">›</span></button>
      {:else if compact}
        <span class="w-7 shrink-0"></span>
      {/if}
    </div>
    {#if !compact || open}
      <div class={compact ? "pr-7 pb-1.5" : ""}>
        {@render goalList(home, away)}
        {#if extra(m)}<p class="mt-1.5 text-center text-xs text-muted">{extra(m)}</p>{/if}
        {#if hasSheet}
          {#if compact}
            <div class="mt-2 text-xs">{@render sheetBody(m, sheet)}</div>
          {:else}
            <details class="mt-1.5 text-xs">
              <summary class="flex min-h-9 cursor-pointer list-none items-center justify-center font-semibold text-accent [&::-webkit-details-marker]:hidden">{t("resSheet")}</summary>
              {@render sheetBody(m, sheet)}
            </details>
          {/if}
        {/if}
      </div>
    {/if}
  </li>
{/snippet}

{#if seasons.loading && !seasons.data}
  <Spinner />
{:else if !seasons.data?.length}
  <p class="mt-6 text-muted">{t("resNone")}</p>
{:else}
  {#if stepper}<div class="mt-5"><SeasonStepper seasons={seasons.data} value={season!} onselect={(s) => (picked = s)} /></div>{/if}

  {#if matches.loading && !matches.data}
    <Spinner />
  {:else if stage}
    <!-- Le parcours de la compétition : toutes les phases d'un coup, on arrive sur la dernière jouée. -->
    {#if stages.length > 1}
      <div class="mt-6 border-b border-line">
        <div class="-mx-4 -mb-px flex gap-1 overflow-x-auto px-4 [scrollbar-width:none] md:mx-0 md:flex-wrap md:overflow-visible md:px-0 [&::-webkit-scrollbar]:hidden" role="tablist" aria-label={t("resStages")} bind:this={railEl}>
          {#if rounds32.length}
            <button type="button" role="tab" aria-selected={onBracket} onclick={() => { stagePick = BRACKET; roundPick = null; showAll = false; }}
              class="shrink-0 whitespace-nowrap border-b-2 px-3.5 py-2.5 text-sm font-semibold transition {onBracket ? 'border-accent text-fg' : 'border-transparent text-muted hover:text-fg'}">{t("resBracket")}</button>
          {/if}
          {#each stages as s (s.key)}
            <button type="button" role="tab" aria-selected={!onBracket && s.key === stage.key} onclick={() => { stagePick = s.key; roundPick = null; showAll = false; }}
              class="shrink-0 whitespace-nowrap border-b-2 px-3.5 py-2.5 text-sm font-semibold transition {!onBracket && s.key === stage.key ? 'border-accent text-fg' : 'border-transparent text-muted hover:text-fg'}">{stageLabel(s.key)}</button>
          {/each}
        </div>
      </div>
    {/if}
    {#if grouped && !onBracket}
      <div class="mt-4 grid grid-cols-8 gap-1.5 sm:flex sm:flex-wrap sm:items-center sm:gap-2" role="group" aria-label={t("resGroup")}>
        <span class="mr-1 text-sm font-semibold text-muted max-sm:hidden" aria-hidden="true">{t("resGroup")}</span>
        {#each groups as g (g.short)}
          <button type="button" aria-pressed={g.short === group?.short} aria-label={g.title} onclick={() => (groupPick = g.short)}
            class="display h-11 rounded-xl border text-base sm:min-w-11 sm:px-3 text-base font-bold transition {g.short === group?.short ? 'border-accent bg-accent text-accent-fg' : 'border-line bg-surface hover:border-accent'}">{g.short}</button>
        {/each}
      </div>
    {/if}
    {#if stepped && !onBracket}
      <div class="mt-3">{@render roundNav()}</div>
    {/if}

    {#if onBracket}
      <div class="mt-5"><Bracket rounds={rounds32} {third} {national} /></div>
    {:else if stage.table}
      <div class="mt-5 grid grid-cols-[minmax(0,1fr)] items-start gap-6 {tables.length ? 'xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] max-w-4xl xl:max-w-none' : 'max-w-3xl'}">
        {#if tables.length}
          <section aria-labelledby="res-table">
            <h2 id="res-table" class="mb-2 text-xl font-bold">{t("resTable")} <span class="font-semibold tabular-nums text-muted">{season}{#if stages.length > 1}{", "}{stageLabel(stage.key)}{/if}{#if stepped}{", "}{t("resAfterRound")} {upto}{/if}</span></h2>
            <div class="grid gap-5">
              {#each tables as tb (tb.title)}
                <div>
                  {#if tb.title}<h3 class="mb-1.5 text-sm font-semibold text-muted">{tb.title}</h3>{/if}
                  {@render standing(tb.lines)}
                </div>
              {/each}
            </div>
            <p class="mt-2 text-xs text-muted">{t("resTableNote")}</p>
          </section>
        {/if}

        <section aria-labelledby="res-matches">
          <h2 id="res-matches" class="mb-2 text-xl font-bold">{t("resMatches")}{#if stepped && round}<span class="font-semibold text-muted">, {roundLabel(round)}</span>{/if}</h2>
          <div class="card px-4 py-1">
            {#each days as d (d.day)}
              <h3 class="mt-3 text-xs font-semibold uppercase tracking-wide text-muted first:mt-2">{dayLabel(d.day)}</h3>
              <ul class="divide-y divide-line/40">
                {#each d.items as m (m.match_id)}{@render matchRow(m, grouped)}{/each}
              </ul>
            {/each}
          </div>
          {#if hiddenCount > 0}<button type="button" class="mt-3 text-sm font-semibold text-accent hover:underline" onclick={() => (showAll = true)}>{t("resShowAll")} ({stage.matches.length})</button>{/if}
        </section>
      </div>
    {:else if singleLegs}
      <section class="mt-5 max-w-3xl" aria-labelledby="res-ties">
        <h2 id="res-ties" class="mb-2 text-xl font-bold">{stageLabel(stage.key)} <span class="font-semibold tabular-nums text-muted">{season}</span></h2>
        <ul class="card divide-y divide-line/40 px-4">{#each stage.matches as m (m.match_id)}{@render matchRow(m)}{/each}</ul>
      </section>
    {:else}
      <section class="mt-5 max-w-3xl" aria-labelledby="res-ties">
        <h2 id="res-ties" class="mb-2 text-xl font-bold">{stageLabel(stage.key)} <span class="font-semibold tabular-nums text-muted">{season}</span></h2>
        <div class="card px-4 py-1">
          <ul class="divide-y divide-line/40">
            {#each ties as tie (tie.id)}
              <li class="py-3">
                <div class="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1.5">
                  <span class="min-w-0 {tie.winner === 'a' ? 'font-bold' : ''}">{@render team(tie.a.club, tie.a.name)}</span>
                  {#if tie.played}
                    <span class="display w-6 text-right text-lg tabular-nums {tie.winner === 'a' ? 'font-extrabold' : 'text-muted'}">{tie.ga}</span>
                  {:else}
                    <span class="row-span-2 self-center text-sm font-semibold tabular-nums text-muted">{shortDate(tie.legs[0].match_date)}</span>
                  {/if}
                  <span class="min-w-0 {tie.winner === 'b' ? 'font-bold' : ''}">{@render team(tie.b.club, tie.b.name)}</span>
                  {#if tie.played}<span class="display w-6 text-right text-lg tabular-nums {tie.winner === 'b' ? 'font-extrabold' : 'text-muted'}">{tie.gb}</span>{/if}
                </div>
                {#if tie.note}<p class="mt-1.5 text-xs leading-relaxed tabular-nums text-muted">{tie.note}</p>{/if}
              </li>
            {/each}
          </ul>
        </div>
      </section>
    {/if}
    {#if edition.data?.played}
      <section class="mt-7 max-w-3xl" aria-labelledby="res-edition">
        <h2 id="res-edition" class="mb-2 text-xl font-bold">{t("resEdition")} <span class="font-semibold tabular-nums text-muted">{season}</span></h2>
        <dl class="card grid grid-cols-2 gap-4 px-4 py-4 sm:grid-cols-4">
          {#each [[t("matchesN"), Number(edition.data.played)], [t("resGoals"), Number(edition.data.goals)], [t("resPerMatch"), (Number(edition.data.goals) / Number(edition.data.played)).toLocaleString(app.lang, { maximumFractionDigits: 2 })], ...(Number(edition.data.counted) === Number(edition.data.played) ? [[t("resSpectators"), Number(edition.data.crowd)]] : [])] as [name, value] (name)}
            <div class="flex flex-col-reverse"><dt class="text-sm text-muted">{name}</dt><dd class="display text-2xl font-bold tabular-nums">{value.toLocaleString(app.lang)}</dd></div>
          {/each}
        </dl>
        {#if edition.data.scorers.length}
          <h3 class="mt-4 mb-2 text-lg font-bold">{t("ovScorers")}</h3>
          <ol class="card divide-y divide-line/40 px-4">
            {#each edition.data.scorers as p, i (i)}
              {@const nt = nationalTeam(p.team as string)}
              <li class="grid min-h-12 grid-cols-[1.5rem_1.5rem_minmax(0,1fr)_auto] items-center gap-3 text-sm">
                <span class="tabular-nums text-muted">{i + 1}</span>
                {#if nt.flag}<Flag code={nt.flag} label={nt.name} size={18} />{:else}<span></span>{/if}
                <span class="truncate font-medium">{p.name}</span>
                <span class="display text-2xl font-bold tabular-nums">{p.n}</span>
              </li>
            {/each}
          </ol>
        {/if}
      </section>
    {/if}
    <p class="mt-4 text-xs text-muted">{t("resSource")}{#if (matches.data ?? []).some((m) => m.result_source)} {t("resWikiNote")}{/if}</p>
  {/if}
{/if}
