<script lang="ts">
  import { countryOf, href, plural } from "../lib/app.svelte";
  import { compName } from "../lib/format";
  import Flag from "./Flag.svelte";
  let { code, countryCode, clubs = null, season = "", logo = null }: { code: string; countryCode: string; clubs?: number | null; season?: string; logo?: string | null } = $props();
  const c = $derived(countryOf(countryCode));
  let broken = $state(false);                       // logo supprimé de Wikimedia depuis la publication : le drapeau du pays prend le relais
  $effect(() => { logo; broken = false; });
</script>

<a class="tile group"
  href={href("competition", code)}>
  {#if logo && !broken}
    <span class="block size-12 shrink-0 overflow-hidden rounded-lg bg-white p-1.5"><img class="size-full object-contain" src={logo} alt="" loading="lazy" onerror={() => (broken = true)} /></span>
  {:else}
    <span class="grid size-12 shrink-0 place-items-center rounded-lg bg-surface-2"><Flag code={c.flag} label={c.name} size={28} /></span>
  {/if}
  <span class="min-w-0">
    <span class="line-clamp-2 break-words font-semibold leading-tight">{compName(code)}</span>
    <span class="line-clamp-2 text-xs text-muted">{[c.name, clubs ? plural(clubs, "clubsN") : "", season].filter(Boolean).join(", ")}</span>
  </span>
</a>
