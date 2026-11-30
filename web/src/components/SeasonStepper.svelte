<script lang="ts">
  // Choix de la saison, comme sur la page club : ‹ et › pour les voisines, la liste native pour toutes. `seasons` : de la plus récente à la plus ancienne.
  import { t } from "../lib/app.svelte";

  let { seasons, value, onselect }: { seasons: string[]; value: string; onselect: (season: string) => void } = $props();
  const at = $derived(seasons.indexOf(value));
  const arrow = "grid size-10 place-items-center rounded-xl border border-line bg-surface text-muted transition hover:bg-surface-2 hover:text-fg disabled:opacity-30";
</script>

<div class="flex items-center gap-1" role="group" aria-label={t("changeSeason")}>
  <button type="button" class={arrow} disabled={at >= seasons.length - 1} aria-label={t("prevSeason")} onclick={() => onselect(seasons[at + 1])}>‹</button>
  <select class="h-10 cursor-pointer rounded-xl border border-line bg-surface px-3 text-sm font-semibold tabular-nums" aria-label={t("changeSeason")} {value} onchange={(e) => onselect(e.currentTarget.value)}>
    {#each seasons as s (s)}<option value={s}>{s}</option>{/each}
  </select>
  <button type="button" class={arrow} disabled={at <= 0} aria-label={t("nextSeason")} onclick={() => onselect(seasons[at - 1])}>›</button>
</div>
