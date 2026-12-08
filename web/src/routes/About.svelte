<script lang="ts">
  import { t } from "../lib/app.svelte";
  import Crumbs from "../components/Crumbs.svelte";
  const blocks = [["about2h", "about2"], ["about6h", "about6"], ["about3h", "about3"], ["about4h", "about4"], ["about5h", "about5"]];
  const repos = [
    ["aboutRepoData", "https://github.com/florentfougeres/OpenFootballBase-Data"],
    ["aboutRepoSite", "https://github.com/florentfougeres/OpenFootballBase"],
    ["aboutRepoSkill", "https://github.com/pbakaus/impeccable"],
  ];
</script>

<Crumbs />
<article class="max-w-3xl">
  <h1 class="text-3xl font-extrabold tracking-tight">{t("aboutTitle")}</h1>
  <p class="mt-3 text-lg text-muted">{t("about1")}</p>
  <p class="mt-3 rounded-lg border border-line bg-surface px-4 py-3">{t("betaNote")}</p>
  {#each blocks as [h, p]}
    <h2 class="mt-8 text-xl font-bold">{t(h)}</h2>
    <p class="mt-2 max-w-[58ch] leading-relaxed">{t(p)}</p>
    {#if p === "about6"}
      <ul class="mt-1">
        {#each repos as [label, url] (url)}<li><a class="link inline-flex min-h-10 items-center gap-1" href={url} target="_blank" rel="noopener">{t(label)}<span aria-hidden="true">↗</span></a></li>{/each}
      </ul>
    {/if}
  {/each}
</article>
