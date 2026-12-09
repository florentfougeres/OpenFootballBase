<script lang="ts">
  import { t, type Row } from "../lib/app.svelte";
  import { q } from "../lib/db";
  import { resource } from "../lib/resource.svelte";
  import Flag from "./Flag.svelte";
  import Logo from "./Logo.svelte";

  // Carte de joueur façon jeu vidéo : niveau (bleu, bronze, argent, or, platine) et note calculés par la commande `ratings` des données.
  // Cachée : on y arrive en cliquant trois fois sur le nom du joueur, ou par `?tab=card`.
  // `big` : prénom et nom plus gros (cartes de la composition, vues de loin), à la taille qui tient dans la carte.
  // `data` : la ligne de `player_rating` déjà lue (effectif en cartes) ; sans elle la carte la lit. `bare` : sans note ni bouton de retour. `scale` : réduction.
  let { pkey, name, flag = null, photo = null, club = null, onclose = () => {}, data = undefined, bare = false, scale = 1, big = false }: {
    pkey: string; name: string; flag?: string | null; photo?: string | null; club?: Row | null; onclose?: () => void; data?: Row | null; bare?: boolean; scale?: number; big?: boolean;
  } = $props();

  const res = resource(async () => {
    if (data !== undefined) return data;
    const [r] = await q(`SELECT tier, rating, position, apps, goals, assists, caps, titles, awards_pts FROM player_rating
      WHERE COALESCE(player_qid, 'name:' || player) = ? ORDER BY rating DESC LIMIT 1`, [pkey]);
    return r ?? null;
  });
  const c = $derived(data !== undefined ? data : res.data);

  // Par niveau : fond, encre du texte, filet, reflets clairs et sombres des bandes, couleur des points.
  type Skin = { sil: string; bg: string; ink: string; line: string; hi: string; lo: string; dot: string };
  const SKIN: Record<string, Skin> = {
    bleu:    { sil: "#050f2e", bg: "linear-gradient(165deg,#4f8cf0 0%,#2250b8 48%,#0f2766 100%)", ink: "#f4f8ff", line: "#cfe0ff", hi: "rgb(255 255 255 / .12)", lo: "rgb(5 15 60 / .18)", dot: "#8fb4ff" },
    bronze:  { sil: "#2b1304", bg: "linear-gradient(165deg,#e3ac74 0%,#a6683a 48%,#5e3519 100%)", ink: "#fff4e6", line: "#f8dcbc", hi: "rgb(255 235 205 / .16)", lo: "rgb(60 25 5 / .2)", dot: "#f2c18d" },
    argent:  { sil: "#18222d", bg: "linear-gradient(165deg,#fbfcfe 0%,#c4ccd6 48%,#7f8a99 100%)", ink: "#18222d", line: "#4a5663", hi: "rgb(255 255 255 / .4)", lo: "rgb(40 55 75 / .12)", dot: "#ffffff" },
    or:      { sil: "#3a2800", bg: "linear-gradient(165deg,#fff0a3 0%,#e8bd45 46%,#a97b10 100%)", ink: "#3a2800", line: "#7a5608", hi: "rgb(255 250 210 / .4)", lo: "rgb(110 70 0 / .15)", dot: "#fff3b0" },
    platine: { sil: "#e0b84e", bg: "linear-gradient(160deg,#26262a 0%,#121214 48%,#050506 100%)", ink: "#f1d68a", line: "#d6ac43", hi: "rgb(226 183 74 / .16)", lo: "rgb(0 0 0 / .35)", dot: "#d6ac43" },
  };
  const skin = $derived(SKIN[c?.tier ?? "bleu"]);
  const ranged = $derived(c && (c.position === "MF" || c.position === "FW"));      // buts et passes : ni gardiens ni défenseurs
  const cells = $derived<[string, number][]>(c ? [
    [t("cardApps"), c.apps],
    ...(ranged ? ([[t("cardGoals"), c.goals], [t("cardAssists"), c.assists]] as [string, number][]) : []),
    ...(c.caps ? ([[t("cardCaps"), c.caps]] as [string, number][]) : []),
    [t("cardTitles"), c.titles],
  ] : []);
  const parts = $derived(name.trim().split(/\s+/));
  const surname = $derived(parts.length > 1 ? parts.slice(1).join(" ") : parts[0]);
  const first = $derived(parts.length > 1 ? parts[0] : "");
  const surnamePx = $derived(big ? Math.max(27, Math.min(46, 200 / (0.66 * Math.max(1, surname.length)))) : null);
  const firstPx = $derived(big ? Math.max(10, Math.min(17, 200 / (0.95 * Math.max(1, first.length)))) : null);
  // Sans photo : un buste générique, parmi quatre, toujours le même pour un joueur donné (calculé sur sa clé).
  const avatar = $derived([...pkey].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7) % 4);

  // Reflet et légère inclinaison qui suivent le pointeur : la souris au survol, le doigt posé sur la carte (le défilement vertical reste libre). Rien si le mouvement est réduit.
  let tilt = $state({ x: 0, y: 0, on: false });
  const move = (e: PointerEvent) => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    tilt = { x: (e.clientX - r.left) / r.width - 0.5, y: (e.clientY - r.top) / r.height - 0.5, on: true };
  };
  const rest = () => (tilt = { x: 0, y: 0, on: false });
</script>

<div class={bare ? "flex flex-col items-center" : "mx-auto mt-4 flex max-w-sm flex-col items-center gap-4 sm:mt-6"} style:zoom={scale === 1 ? null : scale}>
  {#if res.loading && !c}
    <p class="text-sm text-muted">…</p>
  {:else if !c}
    <p class="text-sm text-muted">{t("cardNone")}</p>
  {:else}
    <div class="stage" onpointerdown={move} onpointermove={move} onpointerup={rest} onpointercancel={rest} onpointerleave={rest} role="presentation">
      <div class="pcard" style:transform="rotateY({tilt.x * 12}deg) rotateX({-tilt.y * 12}deg)" style:--hi={skin.hi} style:--lo={skin.lo}
        style:--sx="{(tilt.x + 0.5) * 100}%" style:--sy="{(tilt.y + 0.5) * 100}%"
        role="img" aria-label={`${name} : ${c.rating}, ${t("cardTier_" + c.tier)}`}>
        <div class="face" style:background={skin.bg} style:color={skin.ink}>
          <div class="bands"></div>
          <div class="dots" style:background-image="radial-gradient({skin.dot} 1px, transparent 1.4px)"></div>
          {#if photo}
            <img class="photo" src={photo} alt="" />
          {:else}
            <svg class="photo avatar" style:color={skin.sil} viewBox="0 0 184 228" aria-hidden="true">
              <path d="M2 228 C6 188 40 172 92 168 C144 172 178 188 182 228 Z" fill="currentColor" opacity=".18" />
              <path d="M72 168 L92 190 L112 168" fill="none" stroke="currentColor" stroke-width="3" stroke-linejoin="round" opacity=".2" />
              <path d="M72 132 H112 V170 C104 180 80 180 72 170 Z" fill="currentColor" opacity=".24" />
              <path d="M60 86 C60 64 74 54 92 54 C110 54 124 64 124 86 L122 108 C120 130 108 146 92 146 C76 146 64 130 62 108 Z" fill="currentColor" opacity=".26" />
              <ellipse cx="58" cy="100" rx="5" ry="9" fill="currentColor" opacity=".22" /><ellipse cx="126" cy="100" rx="5" ry="9" fill="currentColor" opacity=".22" />
              {#if avatar === 0}<path d="M59 90 C55 58 76 48 92 48 C108 48 129 58 125 90 C120 74 108 68 92 68 C76 68 64 74 59 90Z" fill="currentColor" opacity=".34" />{/if}
              {#if avatar === 1}<path d="M58 92 C52 56 80 40 104 46 C124 50 132 70 126 92 C122 78 112 66 96 64 C78 64 64 76 58 92Z" fill="currentColor" opacity=".34" />{/if}
              {#if avatar === 2}<path d="M62 106 C64 140 78 150 92 150 C106 150 120 140 122 106 C112 124 72 124 62 106Z" fill="currentColor" opacity=".36" /><path d="M61 84 C62 66 76 60 92 60 C108 60 122 66 123 84 C112 74 72 74 61 84Z" fill="currentColor" opacity=".22" />{/if}
              {#if avatar === 3}<path d="M58 90 C52 62 66 46 92 46 C118 46 132 62 126 90 C122 72 108 64 92 64 C76 64 62 72 58 90Z" fill="currentColor" opacity=".34" /><path d="M62 108 C66 134 80 142 92 142 C104 142 118 134 122 108 C116 124 68 124 62 108Z" fill="currentColor" opacity=".16" />{/if}
            </svg>
          {/if}

          <div class="ident">
            <span class="rating">{c.rating}</span>
            <span class="pos">{c.position ? t("cardPos_" + c.position) : "—"}</span>
            <span class="rule" style:background={skin.line}></span>
            {#if flag}<Flag code={flag} size={30} />{/if}
            {#if club}<span class="club"><Logo {club} size={46} /></span>{/if}
          </div>

          <div class="lower" class:big>
            {#if first}<p class="first" style:font-size={firstPx ? `${firstPx}px` : null}>{first}</p>{/if}
            <p class="surname" style:font-size={surnamePx ? `${surnamePx}px` : null}>{surname}</p>
            <span class="hair" style:--l={skin.line}></span>
            <dl class="stats">
              {#each cells as [k, v] (k)}<div><dd>{v}</dd><dt>{k}</dt></div>{/each}
            </dl>
          </div>
          <div class="sheen" class:on={tilt.on}></div>
        </div>
        <svg class="edge" viewBox="0 0 300 470" aria-hidden="true">
          <path d="M0 62 C0 44 14 34 36 29 C70 22 96 20 118 14 C134 10 142 4 150 2 C158 4 166 10 182 14 C204 20 230 22 264 29 C286 34 300 44 300 62 L300 380 C300 415 260 438 200 452 Q170 458 150 468 Q130 458 100 452 C40 438 0 415 0 380 Z" fill="none" stroke={skin.line} stroke-width="2" stroke-linejoin="round" opacity=".9" />
          <path d="M0 62 C0 44 14 34 36 29 C70 22 96 20 118 14 C134 10 142 4 150 2 C158 4 166 10 182 14 C204 20 230 22 264 29 C286 34 300 44 300 62 L300 380 C300 415 260 438 200 452 Q170 458 150 468 Q130 458 100 452 C40 438 0 415 0 380 Z" transform="translate(150 235) scale(0.95 0.955) translate(-150 -235)" fill="none" stroke={skin.line} stroke-width="0.8" opacity=".4" />
        </svg>
      </div>
    </div>
    {#if !bare}<p class="max-w-xs text-center text-xs text-muted">{t("cardNote")}</p>{/if}
  {/if}
  {#if !bare}<button type="button" class="link inline-flex min-h-10 items-center text-sm" onclick={onclose}>{t("cardBack")}</button>{/if}
</div>

<style>
  .stage { perspective: 900px; touch-action: pan-y; }
  .pcard { position: relative; width: 300px; height: 470px; transition: transform 0.12s ease-out; transform-style: preserve-3d; filter: drop-shadow(0 16px 24px rgb(0 0 0 / 0.28)); user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; }
  /* Silhouette d'écusson : sommet en pointe arrondie, épaules en courbe, bas qui se resserre en pointe. */
  .face, .edge { position: absolute; inset: 0; }
  .face { overflow: hidden; clip-path: path("M0 62 C0 44 14 34 36 29 C70 22 96 20 118 14 C134 10 142 4 150 2 C158 4 166 10 182 14 C204 20 230 22 264 29 C286 34 300 44 300 62 L300 380 C300 415 260 438 200 452 Q170 458 150 468 Q130 458 100 452 C40 438 0 415 0 380 Z"); }
  .edge { pointer-events: none; width: 100%; height: 100%; }

  /* Bandes diagonales fines, comme les cartes spéciales : discrètes, pour que le texte reste net. */
  .bands { position: absolute; inset: 0;
    background:
      linear-gradient(118deg, transparent 0 30%, var(--hi) 30% 36%, transparent 36% 58%, var(--lo) 58% 60%, transparent 60% 72%, var(--hi) 72% 74%, transparent 74%),
      radial-gradient(circle at 14% 10%, var(--hi), transparent 46%); }
  .dots { position: absolute; inset: 0; background-size: 14px 14px; opacity: 0.2; mask-image: linear-gradient(160deg, #000 0%, transparent 50%); -webkit-mask-image: linear-gradient(160deg, #000 0%, transparent 50%); }

  /* Photo : plus petite, fondue sur tous ses bords pour se mêler au fond quel que soit le décor de la photo. */
  .photo { position: absolute; right: 28px; top: 52px; width: 184px; height: 228px; object-fit: cover; object-position: 50% 12%;
    -webkit-mask-image: linear-gradient(transparent 0, #000 13%), radial-gradient(ellipse 57% 58% at 50% 47%, #000 60%, transparent 100%); -webkit-mask-composite: source-in;
    mask-image: linear-gradient(transparent 0, #000 13%), radial-gradient(ellipse 57% 58% at 50% 47%, #000 60%, transparent 100%); mask-composite: intersect; }

  .ident { position: absolute; left: 36px; top: 66px; width: 48px; display: flex; flex-direction: column; align-items: center; gap: 9px; }
  .rating { font: 800 2.9rem/0.9 'Barlow Condensed', Impact, 'Arial Narrow Bold', sans-serif; letter-spacing: -0.01em; font-variant-numeric: tabular-nums; }
  .pos { font-size: 0.78rem; font-weight: 700; letter-spacing: 0.16em; margin-right: -0.16em; opacity: 0.9; }
  .rule { width: 24px; height: 1px; opacity: 0.7; }
  .club { margin-top: 2px; }

  .lower { position: absolute; left: 44px; right: 44px; top: 292px; display: flex; flex-direction: column; align-items: center; }
  .lower.big { top: 270px; }
  .big .hair { margin: 6px 0 12px; }
  .first { margin: 0; font-size: 0.64rem; font-weight: 600; letter-spacing: 0.32em; margin-right: -0.32em; text-transform: uppercase; opacity: 0.72; }
  .surname { margin: 2px 0 0; max-width: 100%; text-align: center; font: 700 1.7rem/1.1 'Barlow Condensed', Impact, 'Arial Narrow Bold', sans-serif; text-transform: uppercase; letter-spacing: 0.14em; margin-right: -0.14em; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .hair { display: block; width: 100%; height: 1px; margin: 10px 0 20px; background: linear-gradient(90deg, transparent, var(--l), transparent); opacity: 0.8; }

  /* Une seule rangée : valeur au-dessus, intitulé fin dessous, filets séparateurs. */
  .stats { display: flex; justify-content: center; width: 100%; margin: 0; }
  .stats > div { flex: 1 1 0; display: flex; flex-direction: column; align-items: center; gap: 3px; padding: 2px 0; }
  .stats > div + div { border-left: 1px solid color-mix(in srgb, currentColor 22%, transparent); }
  .stats dd { margin: 0; font: 700 1.45rem/1 'Barlow Condensed', Impact, 'Arial Narrow Bold', sans-serif; font-variant-numeric: tabular-nums; }
  .stats dt { font-size: 0.56rem; font-weight: 600; letter-spacing: 0.16em; margin-right: -0.16em; text-transform: uppercase; opacity: 0.7; }

  /* Reflet : une lueur claire qui suit le pointeur. */
  .sheen { position: absolute; inset: 0; opacity: 0; transition: opacity 0.2s; pointer-events: none;
    background: radial-gradient(circle at var(--sx) var(--sy), rgb(255 255 255 / 0.45), transparent 45%); mix-blend-mode: soft-light; }
  .sheen.on { opacity: 1; }
  @media (prefers-reduced-motion: reduce) { .pcard { transition: none; } }
</style>
