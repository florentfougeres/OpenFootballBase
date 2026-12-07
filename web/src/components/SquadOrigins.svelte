<script lang="ts">
  import { app, enc, href, t, type Row } from "../lib/app.svelte";
  import { q } from "../lib/db";
  import { resource } from "../lib/resource.svelte";
  import ClubsMap, { type MapStop } from "./ClubsMap.svelte";
  import ErrorBox from "./ErrorBox.svelte";
  import Flag from "./Flag.svelte";
  import Logo from "./Logo.svelte";
  import Spinner from "./Spinner.svelte";

  // D'où vient l'effectif : les clubs où ces joueurs sont passés (carrières Wikipedia), jusqu'à la saison affichée, le club lui-même exclu.
  let { players, season, selfQid, selfTitle }: { players: Row[]; season: string; selfQid: string | null; selfTitle: string } = $props();

  type Origin = { id: string; name: string; qid: string | null; logo: string | null; color: string | null; lat: number | null; lon: number | null; players: Row[] };

  const res = resource(async () => {
    const list = players;
    const keys = [...new Set(list.map((p) => p.key as string))];
    const until = Number(season.slice(0, 4));
    if (!keys.length || !app.has.career) return { clubs: [] as Origin[], known: 0 };
    const rows = await q(`SELECT COALESCE(c.player_qid, 'name:' || c.player) AS key, c.club_name, c.club_link, w.wikidata_qid AS qid, w.logo_url AS logo, w.colors_hex AS color, w.lat, w.lon
        FROM career c LEFT JOIN club w ON ${app.careerHasClubQid ? "w.wikidata_qid = c.club_qid" : "w.wikipedia_title = c.club_link"}
        WHERE c.start_year <= ? AND COALESCE(c.player_qid, 'name:' || c.player) IN (${keys.map(() => "?").join(",")})`, [until, ...keys]);
    const byKey = new Map(list.map((p) => [p.key as string, p]));
    const clubs = new Map<string, Origin>();
    const known = new Set<string>();
    for (const r of rows) {
      known.add(r.key as string);
      if ((selfQid && r.qid === selfQid) || r.club_link === selfTitle) continue;
      const id = String(r.qid ?? r.club_link ?? r.club_name);
      let o = clubs.get(id);
      if (!o) clubs.set(id, (o = { id, name: String(r.club_name), qid: (r.qid as string) ?? null, logo: (r.logo as string) ?? null, color: (r.color as string) ?? null, lat: r.lat as number | null, lon: r.lon as number | null, players: [] }));
      else if (String(r.club_name).length < o.name.length) o.name = String(r.club_name);
      const p = byKey.get(r.key as string)!;
      if (!o.players.includes(p)) o.players.push(p);
    }
    return { clubs: [...clubs.values()].sort((a, b) => b.players.length - a.players.length || a.name.localeCompare(b.name)), known: known.size };
  });

  const clubs = $derived(res.data?.clubs ?? []);
  const stops = $derived<MapStop[]>(clubs.filter((c) => c.lat != null && c.lon != null).map((c) => ({
    id: c.id, lat: c.lat!, lon: c.lon!, name: c.name, logo: c.logo, color: c.color,
    size: Math.min(42, 26 + (c.players.length - 1) * 6), badge: c.players.length > 1 ? String(c.players.length) : undefined,
  })));
  const offMap = $derived(clubs.length - stops.length);

  let picked = $state<string | null>(null);
  let all = $state(false);
  const shown = $derived(all ? clubs : clubs.slice(0, 12));
  const pick = (id: string) => (picked = picked === id ? null : id);
  const choose = (id: string) => {            // depuis la carte : on amène la ligne du club à l'écran
    picked = id;
    if (!shown.some((c) => c.id === id)) all = true;
    requestAnimationFrame(() => document.getElementById(`origin-${id}`)?.scrollIntoView({ block: "nearest", behavior: "smooth" }));
  };
</script>

{#if res.error}
  <ErrorBox message={res.error} />
{:else if res.loading && !res.data}
  <Spinner />
{:else if !clubs.length}
  <p class="card mt-4 p-4 text-muted">{t("originsNone")}</p>
{:else}
  <p class="text-sm text-muted">
    <strong class="font-semibold tabular-nums text-fg">{clubs.length}</strong> {t("originsClubs")},
    <strong class="font-semibold tabular-nums text-fg">{res.data!.known}</strong> {t("originsKnown")} {players.length}
  </p>
  <div class="mt-3 xl:grid xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] xl:items-start xl:gap-4">
    {#if stops.length}<ClubsMap {stops} selected={picked} onselect={choose} label={t("originsTitle")} />{/if}
    <div class="card mt-3 overflow-hidden xl:mt-0">
      <ul class="p-1.5">
        {#each shown as c (c.id)}
          <li id="origin-{c.id}" class="rounded-xl {picked === c.id ? 'bg-surface-2' : ''}">
            <button type="button" class="flex min-h-13 w-full items-center gap-3 rounded-xl px-2.5 py-1.5 text-left transition-colors hover:bg-surface-2" aria-expanded={picked === c.id} onclick={() => pick(c.id)}>
              <Logo club={{ logo_url: c.logo, colors_hex: c.color, club_name: c.name }} size={26} />
              <span class="min-w-0 flex-1">
                <span class="block truncate text-[0.95rem] font-semibold leading-snug">{c.name}</span>
                {#if picked !== c.id}<span class="block truncate text-xs text-muted">{c.players.map((p) => p.player).join(", ")}</span>{/if}
              </span>
              <span class="grid h-6 min-w-6 shrink-0 place-items-center rounded-full px-1.5 text-xs font-bold tabular-nums {c.players.length > 1 ? 'bg-accent-soft text-accent' : 'text-muted'}">{c.players.length}<span class="sr-only"> {t("srcPlayers")}</span></span>
            </button>
            {#if picked === c.id}
              <ul class="pb-2 pl-[3.25rem] pr-2.5">
                {#each c.players as p (p.key)}
                  <li><a class="flex min-h-9 items-center gap-2 text-sm no-underline hover:text-accent hover:underline" href={href("player", enc(p.key))}><Flag code={p.nat_flag} label={p.nationality} size={16} /><span class="min-w-0">{p.player}</span></a></li>
                {/each}
                {#if c.qid}<li><a class="link inline-flex min-h-9 items-center text-xs font-semibold" href={href("club", c.qid)}>{t("originsClubPage")}</a></li>{/if}
              </ul>
            {/if}
          </li>
        {/each}
      </ul>
      {#if clubs.length > 12}
        <button type="button" class="min-h-11 w-full border-t border-line/60 text-sm font-semibold text-accent transition-colors hover:bg-surface-2" onclick={() => (all = !all)}>{all ? t("originsLess") : `${t("originsMore")} (${clubs.length - 12})`}</button>
      {/if}
    </div>
  </div>
  <p class="mt-3 text-xs text-muted">{t("originsNote")}{#if offMap}{" "}{offMap} {t("originsOffMap")}{/if}</p>
{/if}
