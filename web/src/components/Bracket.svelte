<script lang="ts" module>
  export type Team = { club: string | null; name: string; key: string };
  export type Tie = { id: string; a: Team; b: Team; ga: number; gb: number; played: number; pa: number | null; pb: number | null; winner: "a" | "b" | null };
  export type Round = { key: string; label: string; ties: Tie[] };
</script>

<script lang="ts">
  // Tableau d'une phase finale : les deux moitiés convergent vers la finale (champion au centre, petite finale dessous).
  // Sans finale connue (saison en cours), les tours se lisent de gauche à droite.
  import { app, enc, href, t } from "../lib/app.svelte";
  import { clubName, clubOf, nationalTeam } from "../lib/format";
  import Flag from "./Flag.svelte";
  import Logo from "./Logo.svelte";
  import Trophy from "./Trophy.svelte";

  let { rounds, third = null, national = false }: { rounds: Round[]; third?: Tie | null; national?: boolean } = $props();

  const has = (tie: Tie, key: string) => tie.a.key === key || tie.b.key === key;
  // Chaque confrontation se place en face de celles d'où viennent ses deux équipes : on remonte depuis le dernier tour.
  const ordered = $derived.by(() => {
    const out: (Tie | null)[][] = rounds.map((r) => [...r.ties]);
    for (let i = rounds.length - 1; i > 0; i--) {
      const left = new Set(rounds[i - 1].ties);
      const prev: (Tie | null)[] = [];
      for (const tie of out[i]) for (const team of [tie?.a, tie?.b]) {
        const from = team ? [...left].find((x) => has(x, team.key)) : undefined;
        if (from) left.delete(from);
        prev.push(from ?? null);
      }
      const rest = [...left];                                       // tours incomplets : les confrontations sans suite prennent les places vides
      for (let k = 0; k < prev.length && rest.length; k++) if (!prev[k]) prev[k] = rest.shift()!;
      out[i - 1] = [...prev, ...rest];
    }
    return out;
  });

  const final = $derived(rounds.at(-1)?.ties.length === 1 ? rounds.at(-1)!.ties[0] : null);
  const champion = $derived(final?.winner ? final[final.winner] : null);
  const pairs = <T,>(list: T[]) => Array.from({ length: Math.ceil(list.length / 2) }, (_, i) => list.slice(2 * i, 2 * i + 2));
  type Column = { key: string; label: string; side: "left" | "right"; groups: (Tie | null)[][] };
  const columns = $derived.by(() => {
    const col = (i: number, ties: (Tie | null)[], side: "left" | "right"): Column => ({ key: `${rounds[i].key}-${side}`, label: rounds[i].label, side, groups: pairs(ties) });
    if (!final) return { left: ordered.map((ties, i) => col(i, ties, "left")), right: [] as Column[] };
    const before = ordered.slice(0, -1);
    return {
      left: before.map((ties, i) => col(i, ties.slice(0, Math.ceil(ties.length / 2)), "left")),
      right: before.map((ties, i) => col(i, ties.slice(Math.ceil(ties.length / 2)), "right")).reverse(),
    };
  });
  const height = $derived(`${Math.max(1, final ? Math.ceil((ordered[0]?.length ?? 2) / 2) : (ordered[0]?.length ?? 1)) * 6.25}rem`);

  const CODES: [RegExp, string][] = [[/manchester city/i, "MCI"], [/manchester united/i, "MUN"], [/real madrid/i, "RMA"], [/atl[eé]tico/i, "ATM"], [/leverkusen/i, "B04"],
    [/bayern/i, "BAY"], [/paris saint/i, "PSG"], [/inter milan|internazionale/i, "INT"], [/milan/i, "MIL"], [/borussia dortmund/i, "BVB"], [/m[oö]nchengladbach/i, "BMG"],
    [/sporting/i, "SCP"], [/real sociedad/i, "RSO"], [/newcastle/i, "NEW"], [/bod[oø]/i, "BOD"], [/red bull salzburg/i, "SAL"]];
  const codeByFlag = $derived(new Map([...app.countries].map(([code, c]) => [c.flag as string, code])));
  const label = (team: Team) => (team.club ? clubName(clubOf(team.club)) : national ? nationalTeam(team.name).name : team.name);
  const short = (team: Team) => {
    const nt = !team.club && national ? nationalTeam(team.name) : null;
    const fifa = nt?.flag ? codeByFlag.get(nt.flag) : undefined;
    if (fifa && fifa.length === 3) return fifa.toUpperCase();
    const name = label(team);
    // Les homonymes des trois premières lettres (deux Manchester, deux Bayer/Bayern…) ont leur abréviation d'usage.
    const known = CODES.find(([re]) => re.test(name));
    if (known) return known[1];
    const plain = name.replace(/\b(FC|AFC|CF|SC|AC|AS|SS|SL|RC|RB|CA|CD|SV|SK|FK|VfB|VfL|Club|Sporting Clube|de|du)\b\.?/gi, "").trim();
    return plain.replace(/[^\p{L}]/gu, "").slice(0, 3).toUpperCase();
  };
</script>

{#snippet side(team: Team, lost: boolean)}
  <svelte:element this={team.club ? "a" : "span"} href={team.club ? href("club", enc(team.club)) : undefined}
    class="grid justify-items-center gap-1 no-underline {team.club ? 'hover:text-accent' : ''}" title={label(team)} aria-label={label(team)}>
    {#if team.club}<Logo club={clubOf(team.club)} size={28} />
    {:else if national && nationalTeam(team.name).flag}<Flag code={nationalTeam(team.name).flag} label={label(team)} size={24} />
    {:else}<span class="grid size-7 place-items-center rounded-md bg-surface-2 text-[0.625rem] font-bold text-muted" aria-hidden="true">{short(team).slice(0, 2)}</span>{/if}
    <span class="text-[0.6875rem] font-bold leading-none {lost ? 'text-muted line-through' : ''}" aria-hidden="true">{short(team)}</span>
  </svelte:element>
{/snippet}

{#snippet box(tie: Tie)}
  <div class="w-[5.25rem] rounded-xl border border-line bg-surface px-1.5 py-2 text-center">
    <div class="grid grid-cols-2">{@render side(tie.a, tie.winner === "b")}{@render side(tie.b, tie.winner === "a")}</div>
    <p class="mt-1 text-sm font-semibold tabular-nums leading-none">{tie.played ? `${tie.ga} - ${tie.gb}` : "-"}</p>
    {#if tie.pa != null}<p class="mt-0.5 text-[0.625rem] tabular-nums leading-none text-muted">{t("resPens")} {tie.pa}-{tie.pb}</p>{/if}
  </div>
{/snippet}

{#snippet column(c: Column)}
  <div class="flex flex-col" style:height>
    <h3 class="sr-only">{c.label}</h3>
    {#each c.groups as group, g (g)}
      <div class="relative flex flex-1 flex-col">
        {#each group as tie, i (tie?.id ?? i)}
          <div class="flex flex-1 items-center">{#if tie}{@render box(tie)}{:else}<span class="w-[5.25rem]"></span>{/if}</div>
        {/each}
        <!-- Liaison vers le tour suivant : une accolade entre les deux confrontations, ou un simple trait quand il n'y en a qu'une. -->
        <span aria-hidden="true" class="absolute w-1.5 border-line {group.length > 1 ? 'top-1/4 bottom-1/4 border-y' : 'top-1/2 border-t'} {c.side === 'left' ? '-right-1.5' : '-left-1.5'} {group.length > 1 ? (c.side === 'left' ? 'border-r' : 'border-l') : ''}"></span>
      </div>
    {/each}
  </div>
{/snippet}

<div class="card relative overflow-x-auto p-4">          <!-- relative : les titres « sr-only » restent dans la zone qui défile -->
  <div class="mx-auto flex w-max items-center gap-3">
    {#each columns.left as c (c.key)}{@render column(c)}{/each}
    {#if final}
      <div class="flex flex-col items-center justify-center gap-4 px-1">
        {#if champion}
          <div class="grid justify-items-center gap-1.5">
            <span class="text-accent" aria-hidden="true"><Trophy size={40} /></span>
            {@render side(champion, false)}
            <p class="max-w-[7rem] text-center text-sm font-bold leading-tight">{label(champion)}</p>
            <p class="text-[0.6875rem] font-semibold uppercase tracking-wide text-muted">{t("resChampion")}</p>
          </div>
        {/if}
        <div class="grid justify-items-center gap-1">{@render box(final)}<span class="text-[0.6875rem] font-bold uppercase text-accent">{t("stFinal")}</span></div>
        {#if third}<div class="grid justify-items-center gap-1">{@render box(third)}<span class="text-[0.6875rem] font-semibold uppercase text-muted">{t("stThird")}</span></div>{/if}
      </div>
    {/if}
    {#each columns.right as c (c.key)}{@render column(c)}{/each}
  </div>
</div>
