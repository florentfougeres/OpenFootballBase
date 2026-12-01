<script lang="ts">
  // Page demandée absente de la base : le message, puis deux sorties.
  import { href, t } from "../lib/app.svelte";
  import { focusSearch } from "../lib/searchui.svelte";
  let { message }: { message: string } = $props();
</script>

<div class="card mt-4 max-w-xl p-5">
  <p class="font-semibold">{message}</p>
  <div class="mt-3 flex flex-wrap gap-2">
    <button type="button" class="btn min-h-11" aria-haspopup="dialog" onclick={focusSearch}>{t("nfSearch")}</button>
    <a class="btn-ghost min-h-11" href={href("competitions")}>{t("nfComps")}</a>
  </div>
</div>
