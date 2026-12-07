<script lang="ts">
  import { href, nav, t } from "../lib/app.svelte";
  import { page } from "../lib/app.svelte";

  // En-tête mobile (sur grand écran, la barre latérale prend le relais) : un retour quand on est dans une page enfant, sinon la marque ;
  // le titre de la page apparaît quand on a défilé. La recherche est le bouton central de la barre du bas, les réglages sont dans « Plus ».
  let scrolled = $state(false);
  const title = $derived(page.name ?? "");
</script>

<svelte:window onscroll={() => (scrolled = scrollY > 8)} />

<header class="sticky top-0 z-30 border-b bg-bg/90 backdrop-blur transition-colors lg:hidden {scrolled ? 'border-line' : 'border-transparent'}">
  <div class="flex min-h-(--head) items-center gap-1 px-2 pt-[env(safe-area-inset-top)]">
    {#if nav.depth > 0}
      <button type="button" class="grid size-11 shrink-0 place-items-center rounded-xl transition active:bg-surface-2" aria-label={t("back")} onclick={() => history.back()}>
        <svg viewBox="0 0 24 24" class="size-6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 5-7 7 7 7" /></svg>
      </button>
      <span class="display min-w-0 flex-1 truncate text-lg font-bold transition-opacity {scrolled && title ? 'opacity-100' : 'opacity-0'}" aria-hidden="true">{title}</span>
    {:else}
      <a class="display flex min-w-0 flex-1 items-center gap-2 pl-2 text-xl font-extrabold tracking-tight no-underline" href={href("")}>
        <img class="size-7" src={import.meta.env.BASE_URL + "logo.svg"} alt="" width="28" height="28" />OpenFootballBase
      </a>
    {/if}
  </div>
</header>
