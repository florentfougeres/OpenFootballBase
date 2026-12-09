<script lang="ts">
  import { app, href, enc, t, type Row } from "../lib/app.svelte";
  import { q } from "../lib/db";
  import { resource } from "../lib/resource.svelte";
  import PlayerCard from "./PlayerCard.svelte";

  // Effectif en cartes de joueur (œuf de Pâques : trois clics sur le nom du club). Les cartes sont triées par note.
  let { rows, club }: { rows: Row[]; club: Row | null } = $props();
  const keys = $derived([...new Set(rows.map((r) => r.key as string))]);

  const res = resource(async () => {
    const ks = keys;
    if (!ks.length || !app.has.player_rating) return { rating: new Map<string, Row>(), photo: new Map<string, string>() };
    const ph = ks.map(() => "?").join(",");
    const rating = new Map((await q(`SELECT COALESCE(player_qid, 'name:' || player) AS key, tier, rating, position, apps, goals, assists, caps, titles, awards_pts FROM player_rating
      WHERE COALESCE(player_qid, 'name:' || player) IN (${ph})`, ks)).map((r) => [r.key as string, r]));
    const photo = new Map<string, string>();
    if (app.has.player_profile) for (const r of await q(`SELECT COALESCE(player_qid, 'name:' || player) AS key, photo_url FROM player_profile
      WHERE photo_url IS NOT NULL AND COALESCE(player_qid, 'name:' || player) IN (${ph})`, ks)) photo.set(r.key as string, r.photo_url as string);
    return { rating, photo };
  });
  const cards = $derived(rows.map((r) => ({ r, data: res.data?.rating.get(r.key as string) ?? null })).sort((a, b) => (b.data?.rating ?? 0) - (a.data?.rating ?? 0)));
</script>

{#if res.loading && !res.data}
  <p class="mt-6 text-sm text-muted">…</p>
{:else}
  <ul class="mt-6 flex flex-wrap select-none justify-center gap-x-3 gap-y-5 [-webkit-touch-callout:none]">
    {#each cards as { r, data } (r.key + r.shirt_number)}
      {#if data}
        <li><a class="block no-underline" href={href("player", enc(r.key))} aria-label={r.player as string}>
          <PlayerCard bare scale={0.62} pkey={r.key as string} name={r.player as string} flag={r.nat_flag as string | null} photo={res.data?.photo.get(r.key as string) ?? null} {club} {data} />
        </a></li>
      {/if}
    {/each}
  </ul>
  <p class="mt-4 text-center text-xs text-muted">{t("cardNote")}</p>
{/if}
