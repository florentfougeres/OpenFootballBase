<script lang="ts">
  // En-tête d'une compétition, sur le modèle de la fiche joueur : une seule carte (identité à gauche, saison et actions à droite, vues en bas).
  import type { Snippet } from "svelte";

  let { title, logo = null, fallback, sub, actions, tabs }:
    { title: string; logo?: string | null; fallback: Snippet; sub?: Snippet; actions?: Snippet; tabs?: Snippet } = $props();
</script>

<header class="card overflow-hidden">
  <div class="flex flex-wrap items-center gap-x-4 gap-y-3 bg-accent-soft/50 p-3 sm:px-5 sm:py-4">
    <span class="flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-line bg-white p-1.5 sm:size-16">
      {#if logo}<img class="size-full min-h-0 object-contain" src={logo} alt="" />{:else}{@render fallback()}{/if}
    </span>
    <div class="min-w-0 flex-1">
      <h1 class="text-xl font-extrabold leading-tight tracking-tight text-balance sm:text-3xl">{title}</h1>
      {#if sub}<p class="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted">{@render sub()}</p>{/if}
    </div>
    {#if actions}<div class="flex items-center gap-2 max-sm:w-full max-sm:justify-between">{@render actions()}</div>{/if}
  </div>
  {#if tabs}<div class="border-t border-line/60 px-2 empty:hidden sm:px-3">{@render tabs()}</div>{/if}
</header>
