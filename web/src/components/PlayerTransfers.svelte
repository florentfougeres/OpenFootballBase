<script lang="ts">
  import { enc, href, t, type Row } from "../lib/app.svelte";
  import { clubName, clubOf } from "../lib/format";
  import { feeLabel, feeTip, shortDate } from "../lib/transfer";
  import Logo from "./Logo.svelte";

  // Les transferts d'un joueur lus dans les listes de Wikipédia, du plus ancien au plus récent, avec le prix quand la page en donne un.
  // Une barre fine donne l'ordre de grandeur des prix d'un coup d'œil (échelle : le plus gros prix du joueur).
  let { rows }: { rows: Row[] } = $props();
  const biggest = $derived(Math.max(0, ...rows.map((r) => Number(r.fee_eur ?? 0))));
  const side = (name: string | null, key: string | null) => ({ name: key ? clubName(clubOf(key)) : name ?? "", key });
</script>

<section class="card mt-4 overflow-hidden sm:mt-6" aria-labelledby="tr-title">
  <div class="px-5 py-4">
    <h2 id="tr-title" class="text-lg font-bold">{t("trPlTitle")}</h2>
    <p class="mt-1 text-sm text-muted">{t("trPlNote")}</p>
  </div>
  <ul class="divide-y divide-line/40 border-t border-line/60">
    {#each rows as r, i (i)}
      {@const from = side(r.from_club, r.from_club_key)}
      {@const to = side(r.to_club, r.to_club_key)}
      {@const fee = feeLabel(r)}
      <li class="grid min-h-14 grid-cols-[4.5rem_1fr_auto] items-center gap-3 px-5 py-2.5 text-sm">
        <span class="tabular-nums text-muted"><span class="block font-medium text-fg">{r.season}</span>{r.moved_on ? shortDate(r.moved_on) : ""}</span>
        <span class="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5">
          {#each [from, to] as c, n}
            {#if n}<span class="text-muted" aria-hidden="true">→</span><span class="sr-only">{t("mvTo")}</span>{/if}
            {#if c.key}<Logo club={clubOf(c.key)} size={18} /><a class="truncate font-medium hover:text-accent hover:underline" href={href("club", enc(c.key))}>{c.name}</a>
            {:else}<span class="truncate">{c.name}</span>{/if}
          {/each}
          {#if r.kind === "loan"}<span class="rounded-full bg-info-soft px-2 py-0.5 text-xs font-semibold">{t("trLoan")}</span>{/if}
        </span>
        <span class="flex flex-col items-end gap-1">
          {#if fee && r.kind !== "loan"}<span class="rounded-full bg-surface-2 px-2 py-0.5 text-xs font-semibold tabular-nums {r.fee_kind === 'fee' ? 'text-fg' : 'text-muted'}" title={feeTip(r)}>{fee}</span>{/if}
          {#if r.fee_kind === "fee" && r.fee_eur && biggest}<span class="h-1 rounded-full bg-accent" style:width="{Math.max(6, Math.round((72 * Number(r.fee_eur)) / biggest))}px" aria-hidden="true"></span>{/if}
        </span>
      </li>
    {/each}
  </ul>
</section>
