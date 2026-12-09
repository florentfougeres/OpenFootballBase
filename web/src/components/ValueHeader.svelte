<script lang="ts">
  import { t } from "../lib/app.svelte";
  import Badge from "./Badge.svelte";

  // En-tête commun des vues « Valeur » (fiche joueur et page club) : titre, pastille Bêta, bouton « i » qui déplie la méthode.
  let { title }: { title: string } = $props();
  let open = $state(false);
</script>

<div class="flex flex-wrap items-center gap-2">
  <h2 class="text-lg font-bold">{title}</h2>
  <Badge kind="warn">{t("valBeta")}</Badge>
  <button type="button" class="grid size-7 place-items-center rounded-full border border-line text-sm font-bold text-muted hover:text-fg"
    aria-expanded={open} aria-controls="val-info" aria-label={t("valInfoBtn")} title={t("valInfoBtn")} onclick={() => (open = !open)}>i</button>
</div>
<p class="mt-1 text-xs text-muted">{t("valBetaNote")}</p>
{#if open}
  <div id="val-info" class="card mt-3 space-y-2 p-4 text-sm leading-relaxed">
    <h3 class="font-bold">{t("valInfoTitle")}</h3>
    <p>{t("valInfo1")}</p>
    <p>{t("valInfo2")}</p>
    <p>{t("valInfo3")}</p>
    <p>{t("valInfo4")}</p>
    <p><a class="link" href="https://www.mdpi.com/2227-7072/12/3/93" target="_blank" rel="noopener">{t("valInfoLink")}</a></p>
  </div>
{/if}
