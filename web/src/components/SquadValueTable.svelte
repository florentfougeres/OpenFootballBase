<script lang="ts">
  import { app, enc, href, t, type Row } from "../lib/app.svelte";
  import { q } from "../lib/db";
  import { resource } from "../lib/resource.svelte";
  import { money, natLabel, seasonAge } from "../lib/format";
  import Flag from "./Flag.svelte";
  import Spinner from "./Spinner.svelte";
  import ValueHeader from "./ValueHeader.svelte";

  // Tableau détaillé de l'effectif (option de l'onglet Effectif) : numéro, joueur, poste, âge, pays et valeur estimée, triable par colonne.
  // `rows` : les joueurs affichés (filtres compris) ; la valeur et l'âge viennent de `player_value` pour la saison.
  let { rows, season }: { rows: Row[]; season: string } = $props();
  const num = (v: number) => v.toLocaleString(app.lang, { maximumFractionDigits: 0 });

  const res = resource(async () => {
    const s = season.replace("/", "–");
    if (!app.has.player_value) return new Map<string, Row>();
    const r = await q(`SELECT COALESCE(player_qid, 'name:' || player) AS key, value_eur, age FROM player_value WHERE season = ?`, [s]);
    return new Map(r.map((x) => [x.key as string, x]));
  });

  type Col = "pos" | "num" | "player" | "age" | "nat" | "value";
  let sortBy = $state<Col>("pos");
  let dir = $state(1);
  const POS = ["GK", "DF", "MF", "FW"];
  const sortTo = (c: Col) => { if (sortBy === c) dir = -dir; else { sortBy = c; dir = c === "value" ? -1 : 1; } };
  /** Pays dans la langue du site (le nom de l'effectif est celui de la page source : « Francia », « FRA »…). */
  const natOf = (r: Row) => String(r.nat_flag ? natLabel(String(r.nat_flag), String(r.nationality ?? "")) : r.nationality ?? "");
  /** Âge au 1er août de la saison (comme la liste de l'effectif) ; à défaut, celui de l'estimation de valeur. */
  const ageOf = (r: Row, v: Row | null) => seasonAge(r.birth_date, r.precision, season) ?? (v?.age != null ? Math.floor(Number(v.age)) : null);
  const data = $derived(rows.map((r) => ({ r, v: res.data?.get(r.key as string) ?? null })));
  const sorted = $derived.by(() => {
    const k = ({ r, v }: (typeof data)[number]): number | string =>
      sortBy === "pos" ? (POS.indexOf(String(r.position)) + 5) % 5 : sortBy === "num" ? Number(r.shirt_number ?? 999) : sortBy === "player" ? String(r.player)
      : sortBy === "age" ? Number(ageOf(r, v) ?? 99) : sortBy === "nat" ? natOf(r) || "~" : Number(v?.value_eur ?? -1);
    return [...data].sort((a, b) => {
      const x = k(a), y = k(b);
      const c = typeof x === "string" ? x.localeCompare(String(y), app.lang) : (x as number) - (y as number);
      return dir * c || Number(b.v?.value_eur ?? -1) - Number(a.v?.value_eur ?? -1);
    });
  });
  const total = $derived(data.reduce((a, d) => a + Number(d.v?.value_eur ?? 0), 0));
  const rated = $derived(data.filter((d) => d.v?.value_eur != null).length);
  const cols: [Col, string, string][] = $derived([["num", "#", "w-10 text-right"], ["player", t("valPlayer"), "text-left"], ["pos", t("valPos"), "text-left max-sm:hidden"], ["age", t("valAge"), "text-right"], ["nat", t("valNat"), "text-left"], ["value", t("valValue"), "text-right"]]);
</script>

<section class="card mt-4 p-4 sm:p-5">
  <ValueHeader title={t("valSquadTable")} />
  {#if res.loading && !res.data}
    <Spinner />
  {:else}
    <p class="mt-3 text-sm text-muted"><span class="display text-2xl font-extrabold tabular-nums text-fg">{money(total, app.lang)}</span> {t("valSquadTotal")} ({rated}/{rows.length} {t("valClubRated")})</p>
    <div class="mt-3 overflow-x-auto">
      <table class="w-full text-sm">
        <thead>
          <tr class="border-b border-line text-xs text-muted">
            {#each cols as [c, label, cls]}
              <th class="px-2 py-2 font-semibold {cls}" aria-sort={sortBy === c ? (dir > 0 ? "ascending" : "descending") : "none"}>
                <button type="button" class="inline-flex items-center gap-1 font-semibold hover:text-fg {sortBy === c ? 'text-fg' : ''}" onclick={() => sortTo(c)}>{label}{#if sortBy === c}<span aria-hidden="true">{dir > 0 ? "↑" : "↓"}</span>{/if}</button>
              </th>
            {/each}
          </tr>
        </thead>
        <tbody class="divide-y divide-line/60">
          {#each sorted as { r, v } (r.key + "-" + r.shirt_number)}
            <tr class="hover:bg-surface-2">
              <td class="display w-10 px-2 py-1.5 text-right font-bold tabular-nums">{r.shirt_number ?? ""}</td>
              <td class="px-2 py-1.5"><a class="font-medium" href={href("player", enc(String(r.key)))}>{r.player}</a></td>
              <td class="px-2 py-1.5 text-muted max-sm:hidden">{r.position ? t(String(r.position)) : ""}</td>
              <td class="px-2 py-1.5 text-right tabular-nums">{ageOf(r, v) != null ? num(Number(ageOf(r, v))) : ""}</td>
              <td class="px-2 py-1.5"><span class="inline-flex items-center gap-1.5">{#if r.nat_flag}<Flag code={String(r.nat_flag)} label={natOf(r)} size={18} />{/if}<span class="max-sm:hidden">{natOf(r)}</span></span></td>
              <td class="px-2 py-1.5 text-right font-bold tabular-nums">{v?.value_eur != null ? money(Number(v.value_eur), app.lang) : ""}</td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  {/if}
</section>
