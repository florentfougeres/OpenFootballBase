<script lang="ts">
  // Carrière d'entraîneur : l'infobox Wikipedia (clubs ET sélections, adjoint compris) ; à défaut, les mandats Wikidata dans les clubs de la base.
  import { app, enc, href, t } from "../lib/app.svelte";
  import { clubName, clubOf, nationalTeam } from "../lib/format";
  import Flag from "./Flag.svelte";
  import Logo from "./Logo.svelte";

  let { infobox, tenures }: { infobox: any[]; tenures: any[] } = $props();
  const years = (r: any) => {
    const a = Number(String(r.s).slice(0, 4)), b = r.e ? Number(String(r.e).slice(0, 4)) : null;
    return b === null ? `${a}–` : b === a ? String(a) : `${a}–${b}`;
  };
</script>

{#if infobox.length}
  <ul class="card divide-y divide-line/40 overflow-hidden">
    {#each infobox as r, i (i)}
      {@const nat = r.team_logo ? null : nationalTeam(r.team_name)}
      <li class="flex items-center gap-3 px-4 py-2.5 text-sm">
        <span class="grid size-8 shrink-0 place-items-center">
          {#if r.team_logo}<Logo club={{ logo_url: r.team_logo, colors_hex: r.team_colors, club_name: r.team_name }} size={28} />{:else if nat?.flag}<Flag code={nat.flag} size={22} />{/if}
        </span>
        <span class="min-w-0 flex-1 truncate font-semibold">{#if r.team_link && app.clubs.has(r.team_link)}<a class="hover:text-accent hover:underline" href={href("club", enc(r.team_link))}>{clubName(clubOf(r.team_link))}</a>{:else}{nat?.flag ? nat.name : r.team_name}{/if}</span>
        <span class="shrink-0 tabular-nums text-muted">{r.years_raw}</span>
      </li>
    {/each}
  </ul>
  <p class="mt-2 text-xs text-muted">{t("coachInfoboxNote")}</p>
{:else}
  <ul class="card divide-y divide-line/40 overflow-hidden">
    {#each tenures as r, i (i)}
      <li>
        <a class="row" href={href("club", enc(r.club))}>
          <Logo club={clubOf(r.club)} size={32} />
          <span class="min-w-0 flex-1 truncate font-semibold">{clubName(clubOf(r.club))}</span>
          <span class="shrink-0 text-sm tabular-nums text-muted">{years(r)}{#if !r.e}<span class="sr-only"> {t("coachesNow")}</span>{/if}</span>
          <span class="shrink-0 text-muted" aria-hidden="true">›</span>
        </a>
      </li>
    {/each}
  </ul>
  <p class="mt-2 text-xs text-muted">{t("coachesNote")}</p>
{/if}
