<script lang="ts">
  import { t } from "../lib/app.svelte";
  import { shareLink } from "../lib/share";

  // `bare` : l'icône seule, sans cadre, pour le coin d'un en-tête (téléphone).
  let { title, url, bare = false }: { title: string; url: string; bare?: boolean } = $props();
</script>

<button type="button" onclick={() => shareLink(title, url)} title={t("lineupShareShort")}
  class="inline-flex min-h-11 items-center justify-center gap-2 text-sm font-semibold transition active:scale-[0.97] {bare ? 'min-w-11 text-muted' : 'rounded-xl border border-line bg-surface px-4 hover:bg-surface-2'}">
  <svg viewBox="0 0 24 24" class={bare ? "size-5" : "size-[18px]"} fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12M7 8l5-5 5 5M5 12v8h14v-8" /></svg>
  {#if bare}<span class="sr-only">{t("lineupShareShort")}</span>{:else}{t("lineupShareShort")}{/if}
</button>
