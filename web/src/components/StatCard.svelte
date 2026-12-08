<script lang="ts">
  // Une carte de statistiques : une question, sa réponse en tête, puis le graphique.
  import type { Snippet } from "svelte";
  let { title, when = "", value = null, note, children }: { title: string; when?: string; value?: string | null; note: string; children: Snippet } = $props();
</script>

<section class="card min-w-0 p-4 sm:p-5">
  <header class="mb-3">
    <div class="flex flex-wrap items-baseline gap-x-2">
      <h2 class="text-base font-bold">{title}</h2>
      <span class="text-sm text-muted">{when}</span>
      {#if value}<span class="display ml-auto text-2xl font-extrabold tabular-nums">{value}</span>{/if}
    </div>
    <p class="mt-0.5 text-xs text-muted">{note}</p>
  </header>
  {@render children()}
</section>
