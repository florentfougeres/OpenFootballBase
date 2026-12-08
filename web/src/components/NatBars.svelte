<script lang="ts">
  // Classement de nationalités : drapeau, nombre de joueurs, part et barre à l'échelle de la première.
  import { app, type Row } from "../lib/app.svelte";
  import { natLabel } from "../lib/format";
  import Flag from "./Flag.svelte";
  let { rows }: { rows: Row[] } = $props();          // { nat_flag, nationality, n, total }, de la plus présente à la moins présente
  const max = $derived(Number(rows[0]?.n ?? 1));
</script>

<ul class="gap-x-8 sm:columns-2">
  {#each rows as n (n.nat_flag)}
    <li class="grid break-inside-avoid grid-cols-[1.25rem_1fr_auto_3rem] items-center gap-x-2 rounded-md py-1 text-sm hover:bg-surface-2">
      <Flag code={n.nat_flag} label={n.nationality} size={16} />
      <span class="truncate">{natLabel(n.nat_flag, n.nationality)}</span><span class="font-semibold tabular-nums">{n.n}</span>
      <span class="text-right text-xs tabular-nums text-muted">{((100 * Number(n.n)) / Number(n.total)).toLocaleString(app.lang, { maximumFractionDigits: 0 })} %</span>
      <span class="col-span-4 mt-1 h-1 overflow-hidden rounded-full bg-surface-2" aria-hidden="true"><span class="block h-full rounded-full bg-accent" style:width="{Math.max(2, (100 * Number(n.n)) / max)}%"></span></span>
    </li>
  {/each}
</ul>
