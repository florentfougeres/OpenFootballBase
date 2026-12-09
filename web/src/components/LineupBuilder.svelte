<script lang="ts">
  import { untrack } from "svelte";
  import { q } from "../lib/db";
  import { app, route, t } from "../lib/app.svelte";
  import type { Row } from "../lib/app.svelte";
  import { notify } from "../lib/toast.svelte";
  import { shareLink } from "../lib/share";
  import { DISPLAYS, FORMATION_NAMES, FORMATIONS, PATTERNS, TAGS, decodeLineup, defaultStyle, emptyLineup, encodeLineup, roleLabel, type Display, type Line, type Lineup, type Style, type Tag, canvasPhotos } from "../lib/lineup";
  import { ageAt, clubName, clubOf } from "../lib/format";
  import PlayerCard from "./PlayerCard.svelte";
  import PosPill from "./PosPill.svelte";
  import Segmented from "./Segmented.svelte";
  import Sheet from "./Sheet.svelte";

  // Créateur de composition : on choisit une formation, puis un joueur de l'effectif pour chaque poste. La composition se partage par un lien (formation + joueurs dans l'adresse, sans compte) et s'exporte en image.
  // `rows` : les joueurs proposés (effectif d'un club) ; `find` : à défaut, une recherche dans toute la base ; `seed` : les joueurs déjà placés par le lien ouvert. `logo` et `colors` : le blason et les couleurs du club
  // (le club décide du style de départ). `base` : l'adresse (sans la composition) pour le lien de partage et la sauvegarde locale.
  // Téléphone : plein écran. `team` : l'équipe qui préremplit le terrain (nom, écusson) ; `onprefill` ouvre le choix d'une équipe, `onunfill` la retire.
  let { rows = [], find, seed = [], caption, logo = null, colors = [], base, team = null, onprefill, onunfill, onexit, seasons = [], season = null, onseason }:
    { rows?: Row[]; find?: (term: string, line: Line) => Promise<Row[]>; seed?: Row[]; caption: string; logo?: string | null; colors?: string[]; base: string;
      team?: { name: string; image: string | null } | null; onprefill?: () => void; onunfill?: () => void; onexit?: () => void;
      seasons?: string[]; season?: string | null; onseason?: (s: string) => void } = $props();

  let desktop = $state(typeof matchMedia !== "undefined" && matchMedia("(min-width: 1024px)").matches);

  // Tous les joueurs rencontrés (proposés, trouvés, ou venus du lien) : la composition ne garde que leurs clés.
  // Le parent recrée le composant quand le club, la saison ou le lien changent : on ne lit donc ces listes qu'au départ.
  let known = $state<Record<string, Row>>(untrack(() => Object.fromEntries([...rows, ...seed].map((r) => [r.key as string, r]))));
  const byKey = { get: (k: string) => known[k] };
  const fromUrl = () => { const l = decodeLineup(route.query); return l ? { ...l, players: l.players.map((k) => (k && known[k] ? k : null)) } : null; };

  /** Style de départ : en mode « par club », les maillots aux couleurs du club ; sinon des ronds blancs avec les initiales (pas de numéro de maillot quand on pioche dans toute la base). */
  const clubStyle = (): Style => ({ ...defaultStyle(), marker: "jersey", color: colors[0], color2: colors[1] ?? "#ffffff" });
  const firstDisplay: Display = untrack(() => (!desktop ? "photo" : find ? "initials" : "number"));
  const firstStyle = (): Style => untrack(() => (!find && colors.length ? clubStyle() : defaultStyle()));

  // Sauvegarde locale (par adresse) : on retrouve sa composition après un rechargement ou une interruption. Un lien ouvert prime toujours.
  const storeKey = untrack(() => `ofb.lineup.${base}`);
  const restore = (): Lineup | null => {
    try {
      const raw = localStorage.getItem(storeKey); if (!raw) return null;
      const { lineup: l, rows: saved } = JSON.parse(raw);
      for (const r of saved ?? []) if (r?.key && !known[r.key]) known[r.key] = r;
      const back = decodeLineup(new URLSearchParams(l));
      return back ? { ...back, players: back.players.map((k) => (k && known[k] ? k : null)) } : null;
    } catch { return null; }
  };
  let restored = false;
  const start = (): Lineup => {
    const url = fromUrl(); if (url) return url;
    const saved = restore(); if (saved && saved.players.some(Boolean)) { restored = true; return saved; }
    const fresh = { ...emptyLineup(undefined, firstDisplay), style: firstStyle() };
    return untrack(() => (!desktop && team ? { ...fresh, players: eleven(fresh.formation) } : fresh));          // équipe choisie : le onze est posé d'emblée
  };
  let lineup = $state<Lineup>(start());
  $effect(() => { if (restored) { restored = false; notify(t("lineupRestored")); } });

  const slots = $derived(FORMATIONS[lineup.formation]);
  const placed = $derived(new Set(lineup.players.filter(Boolean) as string[]));
  const filled = $derived(placed.size);

  // Annuler / rétablir : chaque changement de composition ou de style est un état mémorisé ; une rafale de changements (un curseur, une couleur) ne compte que pour un pas. Le titre et le sous-titre, frappés lettre par lettre, n'y entrent pas.
  const snap = (l: Lineup) => JSON.stringify({ ...l, title: "", subtitle: "" });
  let cur = untrack(() => snap(lineup)), lastAt = 0, restoring = false;
  let past = $state<string[]>([]), future = $state<string[]>([]);
  $effect(() => {
    const s = snap(lineup);
    if (s === cur) return;
    if (!restoring) { if (Date.now() - lastAt > 500 || !past.length) past = [...past.slice(-49), cur]; future = []; lastAt = Date.now(); }
    restoring = false; cur = s;
  });
  const sameKeys = (l: Lineup) => ({ ...l, title: lineup.title, subtitle: lineup.subtitle });
  function undo() { if (!past.length) return; const prev = past[past.length - 1]; past = past.slice(0, -1); future = [cur, ...future]; restoring = true; lineup = sameKeys(JSON.parse(prev)); }
  function redo() { if (!future.length) return; const next = future[0]; future = future.slice(1); past = [...past, cur]; restoring = true; lineup = sameKeys(JSON.parse(next)); }

  // Sauvegarde locale, un peu après le dernier changement.
  $effect(() => {
    const body = { lineup: encodeLineup(lineup), rows: lineup.players.filter(Boolean).map((k) => known[k!]).filter(Boolean) };
    const id = setTimeout(() => { try { if (filled) localStorage.setItem(storeKey, JSON.stringify(body)); else localStorage.removeItem(storeKey); } catch { /* stockage indisponible : tant pis */ } }, 400);
    return () => clearTimeout(id);
  });

  function setFormation(f: string) {
    // Aucun joueur n'est retiré (les deux formations ont 11 postes) : chacun garde sa ligne (défense, milieu, attaque) tant qu'il reste un poste libre dans cette ligne,
    // sinon il prend le poste libre de la ligne la plus proche. Son numéro libre le suit.
    const cur = FORMATIONS[lineup.formation], to = FORMATIONS[f], ORDER = ["GK", "DF", "MF", "FW"];
    const next = to.map(() => null as string | null), nums = to.map(() => null as number | null), left: { k: string; line: string; n: number | null }[] = [];
    lineup.players.forEach((k, i) => {
      if (!k) return;
      const j = to.findIndex((s, x) => s.line === cur[i].line && !next[x]);
      if (j >= 0) { next[j] = k; nums[j] = lineup.nums[i]; } else left.push({ k, line: cur[i].line, n: lineup.nums[i] });
    });
    for (const x of left) {
      let best = -1, dist = 9;
      to.forEach((s, j) => { if (!next[j]) { const d = Math.abs(ORDER.indexOf(s.line) - ORDER.indexOf(x.line)); if (d < dist) { dist = d; best = j; } } });
      if (best >= 0) { next[best] = x.k; nums[best] = x.n; }
    }
    lineup = { ...lineup, formation: f, players: next, nums };
  }

  /** Un onze d'après l'effectif : à chaque poste, le joueur de la ligne qui a le plus joué (`weight`), sinon le premier de la liste. */
  function eleven(formation: string): (string | null)[] {
    const used = new Set<string>(), ranked = [...rows].sort((a, b) => Number(b.weight ?? 0) - Number(a.weight ?? 0));
    return FORMATIONS[formation].map((s) => {
      const pick = ranked.find((r) => r.position === s.line && !used.has(r.key as string)) ?? null;
      if (pick) used.add(pick.key as string);
      return (pick?.key as string | undefined) ?? null;
    });
  }
  const autoFill = () => { if (!find) lineup = { ...lineup, players: eleven(lineup.formation) }; };

  // Photos : celles des fiches Wikipedia (`player_profile`), cherchées une fois pour les joueurs placés quand on choisit l'affichage « photo ».
  let photos = $state<Record<string, string>>({});
  $effect(() => {
    if ((lineup.display !== "photo" && lineup.display !== "cards") || !app.has.player_profile) return;
    const todo = lineup.players.filter((k): k is string => !!k && /^Q\d+$/.test(k) && !(k in photos));
    if (!todo.length) return;
    q(`SELECT player_qid, photo_url FROM player_profile WHERE player_qid IN (${todo.map(() => "?").join(",")})`, todo)
      .then((r) => { const next = { ...photos }; for (const k of todo) next[k] = ""; for (const x of r) if (x.photo_url) next[x.player_qid as string] = x.photo_url as string; photos = next; })
      .catch(() => {});
  });
  // Notes des cartes (mode caché « cartes ») : niveau et note de `player_rating`, cherchés une fois pour les joueurs placés.
  let ratings = $state<Record<string, Row | null>>({});
  $effect(() => {
    if (lineup.display !== "cards" || !app.has.player_rating) return;
    const todo = lineup.players.filter((k): k is string => !!k && !(k in ratings));
    if (!todo.length) return;
    q(`SELECT COALESCE(player_qid, 'name:' || player) AS key, tier, rating, position, apps, goals, assists, caps, titles, awards_pts FROM player_rating WHERE COALESCE(player_qid, 'name:' || player) IN (${todo.map(() => "?").join(",")})`, todo)
      .then((r) => { const next = { ...ratings }; for (const k of todo) next[k] = null; for (const x of r) next[x.key as string] = x; ratings = next; })
      .catch(() => {});
  });
  /** Œuf de Pâques : trois clics rapprochés sur le rond central du terrain posent les joueurs en cartes (et les retirent). */
  let taps = 0, tapTimer: ReturnType<typeof setTimeout> | undefined, beforeCards: Display = "number";
  function centreTap() {
    if (!app.has.player_rating) return;
    clearTimeout(tapTimer); tapTimer = setTimeout(() => (taps = 0), 700);
    if (++taps < 3) return;
    taps = 0;
    const on = lineup.display !== "cards";
    if (on) beforeCards = lineup.display;
    setDisplay(on ? "cards" : beforeCards);
    notify(t(on ? "lineupCardsOn" : "lineupCardsOff"));
  }
  const isCards = $derived(lineup.display === "cards");
  /** Texte du rond selon l'affichage choisi. */
  const badge = (i: number, r: Row) =>
    lineup.display === "number" ? String(r.shirt_number ?? initials(String(r.player)))
    : lineup.display === "free" ? String(lineup.nums[i] ?? i + 1)
    : lineup.display === "position" ? roleLabel(slots[i].role, app.lang)
    : lineup.display === "none" ? ""
    : initials(String(r.player));
  const photoOf = (i: number) => ((lineup.display === "photo" || lineup.display === "cards") && lineup.players[i] ? photos[lineup.players[i]!] || "" : "");
  const PALETTE = ["#ffffff", "#111827", "#b91c1c", "#ea580c", "#eab308", "#15803d", "#1d4ed8", "#7c3aed"];
  const JERSEY = "M-0.36 -0.9 L-0.98 -0.5 L-0.78 0 L-0.52 -0.18 L-0.52 0.92 L0.52 0.92 L0.52 -0.18 L0.78 0 L0.98 -0.5 L0.36 -0.9 Q0 -0.62 -0.36 -0.9 Z";
  const ms = $derived((lineup.style.size / 100) * (desktop ? 1 : 1.3)), ls = $derived(lineup.style.label / 100), ns = $derived((lineup.style.name / 100) * (desktop ? 1 : 1.35));
  // Taille des cartes : la plus grande qui ne se chevauche dans aucune formation (deux cartes se touchent si leurs écarts sont plus petits que leur largeur et leur hauteur, à 10 % près), au plus 14 unités ; le curseur de taille du style la modifie.
  const CARD_RATIO = 470 / 300;
  const fitW = $derived.by(() => {
    const ps = slots.map(at); let w = 14;
    for (let a = 0; a < ps.length; a++) for (let b = a + 1; b < ps.length; b++) w = Math.min(w, Math.max(Math.abs(ps[a].x - ps[b].x), Math.abs(ps[a].y - ps[b].y) / CARD_RATIO));
    return Math.max(7, w * 1.1);          // le bas d'une carte est en pointe : un léger recouvrement reste net
  });
  const CW = $derived(fitW * (lineup.style.size / 100)), CH = $derived(fitW * (lineup.style.size / 100) * CARD_RATIO);          // une carte : largeur et hauteur en unités du terrain
  const isJersey = $derived(lineup.style.marker === "jersey" && lineup.display !== "photo" && lineup.display !== "cards");          // avec les photos, le marqueur reste un rond
  /** Encre lisible sur une couleur de fond. */
  const ink = (hex: string) => { const n = parseInt(hex.replace("#", "").padEnd(6, "0").slice(0, 6), 16); return 0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255) > 150 ? "#111827" : "#ffffff"; };
  const R = 2.8, Z = 1.3;          // Z : zoom des photos, calées sur le haut (le visage est le plus souvent en haut de l'image)
  /** Taille du texte d'un marqueur : celle demandée (curseur « numéro »), réduite pour que le texte tienne toujours dans le maillot (unités du maillot) ou dans le rond. */
  const fitJersey = (txt: string, ls: number) => Math.min(0.9 * ls, 0.76 / (0.66 * Math.max(1, txt.length)));
  const fitCircle = (txt: string, ms: number, ls: number) => Math.min(2.7 * ms * ls, (R * ms * 1.4) / (0.66 * Math.max(1, txt.length)));

  const W = 68, H = 105;          // le terrain en unités (68 × 105 : rapport des vraies dimensions)
  // Lisibilité : aucun texte du terrain ne descend sous 8 px à l'écran, quelle que soit la largeur du terrain (en unités du terrain : 8 px ÷ pixels par unité).
  let pitchPx = $state(0);
  const minU = $derived(pitchPx > 0 ? 8 / (pitchPx / W) : 0);
  const unit = $derived(Math.max(ns, minU / 1.8));          // échelle des plaques de nom
  const k = $derived(pitchPx > 0 ? pitchPx / W : 5);          // pixels à l'écran par unité du terrain
  const floorF = $derived(Math.max(0.5, Math.min(1, minU / (1.8 * unit))));

  /** Noms sous les ronds : sur grand écran, en capitales sur une plaque sombre (comme à la télé) ; sur téléphone, en clair à même la pelouse.
   *  Chaque plaque reste centrée sous son marqueur ; si elle déborde du terrain ou touche sa voisine, son texte rétrécit (le plus large d'abord) sans passer sous 8 px à l'écran ;
   *  en dernier recours seulement, les plaques s'écartent l'une de l'autre. */
  const GAP = 0.8;
  /** Largeur réelle d'un texte, mesurée par un texte invisible placé dans le SVG et rendu à la taille réelle : même police, mêmes arrondis (à 10 px les lettres sont environ 13 % plus larges qu'à grande taille,
   *  ce qui faisait déborder les noms larges comme MARQUINHOS). */
  let probe: SVGTextElement | undefined = $state();
  let measured = $state(0);          // change quand les mesures sont à refaire (SVG monté, polices chargées)
  const widths = new Map<string, number>();
  $effect(() => {
    if (!probe) return;
    const redo = () => { widths.clear(); untrack(() => { measured++; }); };          // la lecture du compteur est isolée : l'effet ne dépend que du texte de mesure
    redo();
    document.fonts?.ready.then(redo);
  });
  const textW = (str: string, fs: number) => {
    const key = `${fs.toFixed(3)}|${str}`;
    let w = widths.get(key); if (w !== undefined) return w;
    if (!probe) return str.length * 0.78 * fs;
    probe.setAttribute("font-size", String(fs)); probe.textContent = str; w = probe.getComputedTextLength();
    widths.set(key, w); return w;
  };
  const plates = $derived.by(() => {
    measured; desktop;
    const info = slots.map((s, i) => ({ i, name: cased(shortName(String(known[lineup.players[i] ?? ""]?.player ?? ""))), cx: px(s.x), y: py(s.y) }))
      .filter((o) => lineup.players[o.i] && o.name).sort((a, b) => a.y - b.y);
    const rowsOf: (typeof info)[] = [];
    for (const o of info) { const row = rowsOf[rowsOf.length - 1]; if (row && o.y - row[0].y < 8) row.push(o); else rowsOf.push([o]); }
    const ext = isJersey ? R * 1.15 * 0.95 * ms : R * ms;          // demi-hauteur du marqueur
    const u = unit, out: Record<number, { fs: number; label: string; x0: number; y0: number; w: number; h: number; tx: number; ty: number }> = {};
    for (const row of rowsOf) {
      row.sort((a, b) => a.cx - b.cx);
      const f = row.map(() => 1), nat = row.map((o) => textW(o.name, 1.8 * u) * 1.03 + (desktop ? 3 : 0.8) * u), wd = (n: number) => nat[n] * f[n];
      for (let it = 0; it < 400; it++) {
        let changed = false;
        row.forEach((o, n) => { if ((o.cx - wd(n) / 2 < 1 || o.cx + wd(n) / 2 > W - 1) && f[n] > floorF) { f[n] -= 0.03; changed = true; } });
        for (let n = 0; n + 1 < row.length; n++) {
          if (row[n + 1].cx - wd(n + 1) / 2 - (row[n].cx + wd(n) / 2) >= GAP) continue;
          const wide = wd(n) >= wd(n + 1) ? n : n + 1, m = f[wide] > floorF ? wide : wide === n ? n + 1 : n;
          if (f[m] > floorF) { f[m] -= 0.03; changed = true; }
        }
        if (!changed) break;
      }
      const w = row.map((_, n) => wd(n)), L = row.map((o, n) => o.cx - w[n] / 2);
      for (let n = 1; n < L.length; n++) L[n] = Math.max(L[n], L[n - 1] + w[n - 1] + GAP);
      let limit = W - 1;
      for (let n = L.length - 1; n >= 0; n--) { L[n] = Math.min(L[n], limit - w[n]); limit = L[n] - GAP; }
      row.forEach((o, n) => {
        const x0 = Math.max(L[n], 1), y0 = o.y + ext + 0.5, h = 3.1 * u, g = Math.max(f[n], floorF);
        out[o.i] = { fs: 1.8 * g * u, label: o.name, x0, y0, w: w[n], h, tx: x0 + w[n] / 2, ty: y0 + h / 2 + 0.68 * g * u };
      });
    }
    return out;
  });
  const cased = (name: string) => (desktop ? name.toUpperCase() : name);

  /** La pastille d'un joueur : une image (écusson, drapeau) ou son âge ; rien quand la donnée manque. */
  const now = new Date();
  const tagOf = (i: number): { image?: string; text?: string } | null => {
    const r = lineup.players[i] ? byKey.get(lineup.players[i]!) : null;
    if (!r || lineup.tag === "none" || lineup.display === "cards") return null;
    if (lineup.tag === "age") return r.birth ? { text: String(ageAt(String(r.birth), now.getFullYear(), now.getMonth() + 1, now.getDate())) } : null;
    const image = lineup.tag === "nat" ? (r.nat_flag ? flagSrc(String(r.nat_flag)) : null) : r.club ? (clubOf(String(r.club)).logo_url as string | null) : logo;
    return image ? { image } : null;
  };
  /** Centre et rayon de la pastille : l'âge en haut à droite du rond, l'écusson et le drapeau en bas. */
  const tagAt = (i: number) => { const p = at(slots[i]), r = R * ms; return { x: p.x + r * 0.8, y: p.y + (lineup.tag === "age" ? -r : r) * 0.72, r: r * 0.42 }; };

  // Choix du joueur : sur grand écran dans le panneau, sur téléphone dans un tiroir en bas (le terrain reste visible au-dessus, décalé pour que le poste choisi ne soit jamais caché).
  let open = $state<number | null>(null), search = $state("");
  const slotRole = $derived(open === null ? null : slots[open]);
  let found = $state<Row[]>([]), searching = $state(false);
  // Recherche dans toute la base : courte attente après la frappe ; une réponse tardive d'une frappe précédente est ignorée.
  $effect(() => {
    const term = search.trim(), line = slotRole?.line;
    if (!find || open === null || !line) return;
    if (term.length < 2) { found = []; searching = false; return; }
    searching = true;
    let alive = true;
    const id = setTimeout(() => find(term, line).then((r) => { if (alive) { found = r; searching = false; } }).catch(() => { if (alive) searching = false; }), 200);
    return () => { alive = false; clearTimeout(id); };
  });
  const candidates = $derived.by(() => {
    if (!slotRole) return [] as Row[];
    if (find) return found;
    const q = search.trim().toLocaleLowerCase();
    const list = q ? rows.filter((r) => String(r.player).toLocaleLowerCase().includes(q)) : rows;
    const rank = (r: Row) => (r.position === slotRole.line ? 0 : 1);
    return [...list].sort((a, b) => rank(a) - rank(b));
  });
  /** Poste libre suivant (après `i`, en bouclant) : après un joueur posé sur un poste vide, on enchaîne. */
  const nextEmpty = (i: number, players: (string | null)[]) => {
    for (let d = 1; d < players.length; d++) { const j = (i + d) % players.length; if (!players[j]) return j; }
    return null;
  };
  function assign(i: number, key: string | null) {
    const players = [...lineup.players], wasEmpty = !players[i];
    if (key) {
      if (!known[key]) { const r = found.find((x) => x.key === key); if (r) known[key] = r; }
      const from = players.indexOf(key);
      if (from >= 0) players[from] = players[i];          // le joueur change de poste : l'occupant précédent prend sa place
      players[i] = key;
    } else players[i] = null;
    lineup = { ...lineup, players };
    open = key && wasEmpty ? nextEmpty(i, players) : null;
    search = "";
  }
  const closePicker = () => { open = null; search = ""; };

  // Téléphone : le tiroir occupe le bas de l'écran ; le terrain monte juste assez pour que le poste choisi (et son nom) reste au-dessus.
  let shift = $state(0), pitchBox: HTMLDivElement | undefined = $state();
  $effect(() => {
    const i = open; desktop; ms;
    if (i === null || desktop || !svg || !pitchBox) { shift = 0; return; }
    const raf = requestAnimationFrame(() => {
      const slot = svg!.querySelectorAll("g[role=button]")[i]?.getBoundingClientRect(); if (!slot) return;
      const natural = slot.bottom + shift, trayTop = innerHeight * 0.56, topRoom = pitchBox!.getBoundingClientRect().top + shift - 8;
      shift = Math.round(Math.min(Math.max(0, natural + 36 - trayTop), Math.max(0, topRoom)));
    });
    return () => cancelAnimationFrame(raf);
  });

  /** Titre de la composition : celui qu'on a saisi, sinon la légende du club. */
  const heading = $derived(lineup.title.trim() || caption);
  const cleared = (): Lineup => ({ ...emptyLineup(lineup.formation, lineup.display), title: lineup.title, subtitle: lineup.subtitle, opts: lineup.opts, style: lineup.style });
  const initials = (name: string) => name.split(/\s+/).filter(Boolean).map((w) => w[0]).join("").slice(0, 2).toUpperCase();
  const shortName = (name: string) => (name.length <= 11 ? name : name.split(" ").slice(-1)[0]);
  const px = (x: number) => (x / 100) * W;
  const py = (y: number) => ((lineup.opts.gkTop ? 100 - y : y) / 100) * H;          // « gardien en haut » : le terrain est retourné
  const pts = (list: [number, number][]) => list.map(([u, v]) => `${u.toFixed(2)},${v.toFixed(2)}`).join(" ");
  const rect = (x: number, y: number, w: number, h: number): [number, number][] => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
  const circle = (cx: number, cy: number, r: number): [number, number][] => Array.from({ length: 64 }, (_, i) => [cx + r * Math.cos((i / 64) * 2 * Math.PI), cy + r * Math.sin((i / 64) * 2 * Math.PI)]);
  const at = (s: { x: number; y: number }) => ({ x: px(s.x), y: py(s.y) });
  const SHADOW = "M0 -1.55a0.8 0.8 0 1 1 0 1.6a0.8 0.8 0 1 1 0 -1.6ZM-1.55 1.7c0 -1.1 0.7 -1.5 1.55 -1.5s1.55 0.4 1.55 1.5Z";          // silhouette d'un poste libre
  const flagSrc = (code: string) => `${import.meta.env.BASE_URL}flags/${code}.svg`;
  let tab = $state<"formation" | "style" | "options">("formation");
  // Téléphone : tout tient sur un écran. Le terrain prend la hauteur disponible et les réglages s'ouvrent dans une feuille ; sur grand écran ils restent à côté du terrain.
  let settings = $state(false), menu = $state(false);
  let areaW = $state(0), areaH = $state(0);          // téléphone : la place laissée au terrain
  $effect(() => {
    const mq = matchMedia("(min-width: 1024px)"), on = () => (desktop = mq.matches);
    mq.addEventListener("change", on); on();
    return () => mq.removeEventListener("change", on);
  });

  const toggleTag = (g: Tag) => (lineup.tag = lineup.tag === g ? "none" : g);

  // Photo et maillot s'excluent : avec les photos le marqueur est un rond ; en quittant « photo », le marqueur d'avant revient.
  let lastMarker = untrack(() => lineup.style.marker);
  function setDisplay(d: Display) {
    if (d === "photo" && lineup.display !== "photo") { lastMarker = lineup.style.marker; lineup.style.marker = "circle"; }
    else if (d !== "photo" && lineup.display === "photo") lineup.style.marker = lastMarker;
    lineup.display = d;
  }

  const share = () => shareLink(heading, `${location.origin}${location.pathname}${base}&${encodeLineup(lineup)}`);

  let svg: SVGSVGElement | undefined = $state();
  let shot = $state<{ url: string; file: File } | null>(null);
  async function saveToPhotos() {
    if (!shot) return;
    const files = [shot.file];
    try {
      if (navigator.canShare?.({ files })) { await navigator.share({ files, title: heading }); return; }
    } catch (e: any) { if (e?.name === "AbortError") return; }
    const a = document.createElement("a"); a.href = shot.url; a.download = shot.file.name; a.click();          // navigateur sans partage de fichier : téléchargement
  }
  /** Police des cartes (Barlow Condensed) en base64 : une image SVG ne charge aucune police externe. */
  let fontCss: string | null = null;
  async function cardFonts(): Promise<string> {
    if (fontCss !== null) return fontCss;
    const out: string[] = [];
    for (const sheet of [...document.styleSheets]) {
      let rules: CSSRuleList; try { rules = sheet.cssRules; } catch { continue; }
      for (const r of [...rules]) {
        if (!(r instanceof CSSFontFaceRule) || !r.style.getPropertyValue("font-family").includes("Barlow Condensed")) continue;
        const m = r.style.getPropertyValue("src").match(/url\(["']?([^"')]+\.woff2)["']?\)/); if (!m) continue;
        try {
          const bytes = new Uint8Array(await (await fetch(new URL(m[1], sheet.href ?? location.href))).arrayBuffer());
          let bin = ""; for (let i = 0; i < bytes.length; i += 8192) bin += String.fromCharCode(...bytes.subarray(i, i + 8192));
          const range = r.style.getPropertyValue("unicode-range");
          out.push(`@font-face{font-family:'Barlow Condensed';font-weight:${r.style.getPropertyValue("font-weight")};${range ? `unicode-range:${range};` : ""}src:url(data:font/woff2;base64,${btoa(bin)}) format('woff2')}`);
        } catch { /* police absente : la carte prend la police de repli */ }
      }
    }
    return (fontCss = out.join(""));
  }
  const dataUrl = async (src: string): Promise<string | null> => {
    try {
      const blob = await (await fetch(src)).blob();
      return await new Promise<string>((ok, ko) => { const fr = new FileReader(); fr.onload = () => ok(String(fr.result)); fr.onerror = () => ko(new Error("read")); fr.readAsDataURL(blob); });
    } catch { return null; }
  };
  /** Mode cartes : chaque vraie carte (HTML) devient une image — copie du DOM avec ses styles calculés, polices et images en base64 dans un SVG — dessinée sur le canvas à sa place. */
  async function drawCards(ctx: CanvasRenderingContext2D, scale: number) {
    if (!pitchBox) return;
    const css = await cardFonts();
    const copyable = await canvasPhotos([...pitchBox.querySelectorAll<HTMLImageElement>("[data-card] img.photo")].map((x) => x.src));
    for (const holder of pitchBox.querySelectorAll<HTMLElement>("[data-card]")) {
      const stage = holder.querySelector<HTMLElement>(".stage"), p = at(slots[Number(holder.dataset.card)]);
      if (!stage) continue;
      try {
        const clone = stage.cloneNode(true) as HTMLElement;
        const from = [stage, ...stage.querySelectorAll<Element>("*")], to = [clone, ...clone.querySelectorAll<Element>("*")];
        from.forEach((o, n) => { const cs = getComputedStyle(o); let txt = ""; for (const prop of cs) txt += `${prop}:${cs.getPropertyValue(prop)};`; to[n].setAttribute("style", txt); });
        to.forEach((n) => { if (n.classList.contains("surname") || n.classList.contains("first")) (n as HTMLElement).style.cssText += "text-overflow:clip;overflow:visible;"; });          // la mesure du texte diffère à peine d'un rendu à l'autre : pas de « … » sur l'image
        await Promise.all(to.filter((n): n is HTMLImageElement => n instanceof HTMLImageElement).map(async (im) => {
          const d = await dataUrl(copyable.get(im.src) ?? im.src);
          if (d) im.setAttribute("src", d); else im.remove();
        }));
        clone.style.cssText += "width:300px;height:470px;zoom:1;filter:none;transform:none;";
        const svgText = `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="470"><style>${css}</style><foreignObject width="300" height="470">${new XMLSerializer().serializeToString(clone)}</foreignObject></svg>`;
        // Adresse `data:` et non `blob:` : avec un `foreignObject`, une adresse blob rend le canvas « taché » et l'export impossible.
        const img = new Image();
        await new Promise<void>((ok, ko) => { img.onload = () => ok(); img.onerror = () => ko(new Error("card")); img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgText)}`; });
        ctx.drawImage(img, (p.x - CW / 2) * scale, (p.y - CH / 2) * scale, CW * scale, CH * scale);
      } catch { /* une carte qui ne se dessine pas manque sur l'image, les autres restent */ }
    }
  }
  const closeShot = () => { if (shot) URL.revokeObjectURL(shot.url); shot = null; };
  /** Image PNG : le terrain est un SVG aux couleurs fixes, dessiné tel quel sur un canvas (aucune bibliothèque). */
  async function exportPng() {
    if (!svg) return;
    const clone = svg.cloneNode(true) as SVGSVGElement;
    clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    clone.querySelectorAll("[data-ui], [data-logo], [data-photo], [data-tag], clipPath[data-ext]").forEach((n) => n.remove());          // l'interface (zones de tap, poste actif) n'est pas dans l'image ; une image externe ne se charge pas dans un SVG exporté : on la dessine sur le canvas
    const scale = 12;
    clone.setAttribute("width", String(W * scale)); clone.setAttribute("height", String(H * scale));
    const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(clone)], { type: "image/svg+xml" }));
    try {
      const img = new Image();
      await new Promise<void>((ok, ko) => { img.onload = () => ok(); img.onerror = () => ko(new Error("svg")); img.src = url; });
      const FOOT = 6;          // bandeau sous le terrain (filigrane) : l'image est plus haute que le terrain, rien ne se chevauche
      const c = document.createElement("canvas"); c.width = W * scale; c.height = (H + FOOT) * scale;
      const ctx = c.getContext("2d")!;
      ctx.fillStyle = "#00462c"; ctx.fillRect(0, 0, W * scale, H * scale);
      ctx.fillStyle = "#14281d"; ctx.fillRect(0, H * scale, W * scale, FOOT * scale);
      ctx.drawImage(img, 0, 0);
      if (logo) {
        try {
          const lg = new Image(); lg.crossOrigin = "anonymous";
          await new Promise<void>((ok, ko) => { lg.onload = () => ok(); lg.onerror = () => ko(new Error("logo")); lg.src = logo; });
          const f = Math.min(8 / lg.naturalWidth, 8 / lg.naturalHeight) * scale;
          ctx.drawImage(lg, 8.5 * scale - (lg.naturalWidth * f) / 2, 8.5 * scale - (lg.naturalHeight * f) / 2, lg.naturalWidth * f, lg.naturalHeight * f);
        } catch { /* sans blason si l'image ne se charge pas */ }
      }
      // Photos des joueurs : dessinées sur le canvas, rognées en rond et alignées sur le haut (le visage).
      const copyable = await canvasPhotos(slots.map((_, i) => photoOf(i)).filter(Boolean));
      await Promise.all(slots.map(async (s, i) => {
        const src = copyable.get(photoOf(i)); if (!src) return;
        try {
          const ph = new Image(); ph.crossOrigin = "anonymous";
          await new Promise<void>((ok, ko) => { ph.onload = () => ok(); ph.onerror = () => ko(new Error("photo")); ph.src = src; });
          const side = Math.min(ph.naturalWidth, ph.naturalHeight) / Z, p = at(s), cx = p.x * scale, cy = p.y * scale, rr = (R * ms - 0.25) * scale;
          ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, rr, 0, Math.PI * 2); ctx.clip();
          const tag = tagOf(i);
          if (tag) {          // la pastille est déjà dessinée : la photo ne passe pas par-dessus
            const g = tagAt(i), half = g.r * (tag.text ? 1.35 : 1);
            ctx.beginPath(); ctx.rect(0, 0, c.width, c.height);
            ctx.roundRect((g.x - half) * scale, (g.y - g.r) * scale, half * 2 * scale, g.r * 2 * scale, g.r * scale);
            ctx.clip("evenodd");
          }
          ctx.drawImage(ph, (ph.naturalWidth - side) / 2, 0, side, side, cx - rr, cy - rr, rr * 2, rr * 2);
          ctx.restore();
        } catch { /* les initiales restent si la photo ne se charge pas */ }
      }));
      // Écussons et drapeaux des pastilles : dessinés sur le canvas aux mêmes places.
      await Promise.all(slots.map(async (_, i) => {
        const src = tagOf(i)?.image; if (!src) return;
        try {
          const im = new Image(); im.crossOrigin = "anonymous";
          await new Promise<void>((ok, ko) => { im.onload = () => ok(); im.onerror = () => ko(new Error("tag")); im.src = src; });
          const g = tagAt(i), d = (g.r * 1.45) * scale, f = d / Math.max(im.naturalWidth || 1, im.naturalHeight || 1);
          ctx.drawImage(im, g.x * scale - (im.naturalWidth * f) / 2, g.y * scale - (im.naturalHeight * f) / 2, im.naturalWidth * f, im.naturalHeight * f);
        } catch { /* sans écusson ni drapeau */ }
      }));
      if (isCards) await drawCards(ctx, scale);
      // Filigrane : le logo du site et « Fait avec OpenFootballBase », centrés dans le bandeau.
      {
        const label = t("lineupBuiltWith"), fy = (H + FOOT / 2) * scale;
        ctx.font = `700 ${2.3 * scale}px system-ui, -apple-system, 'Segoe UI', sans-serif`; ctx.textBaseline = "middle";
        const tw = ctx.measureText(label).width, size = 3.6 * scale, gap = 1.2 * scale, x0 = (W * scale - (size + gap + tw)) / 2;
        try {
          const lg = new Image();
          await new Promise<void>((ok, ko) => { lg.onload = () => ok(); lg.onerror = () => ko(new Error("logo")); lg.src = `${import.meta.env.BASE_URL}logo.svg`; });
          ctx.drawImage(lg, x0, fy - size / 2, size, size);
        } catch { /* sans logo : le texte reste */ }
        ctx.fillStyle = "rgba(255,255,255,0.9)"; ctx.fillText(label, x0 + size + gap, fy);
      }
      const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, "image/png"));
      if (!blob) throw new Error("png");
      const name = `${heading.replace(/[^\w-]+/g, "_")}-${lineup.formation}.png`;
      // Téléphone : l'image s'affiche avec un bouton « Enregistrer dans Photos » (feuille de partage du système, geste frais de l'utilisateur) au lieu d'aller dans Téléchargements.
      if (!desktop) { shot = { url: URL.createObjectURL(blob), file: new File([blob], name, { type: "image/png" }) }; return; }
      const a = document.createElement("a"); a.href = URL.createObjectURL(blob);
      a.download = name; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      notify(t("lineupPngDone"));
    } catch { notify(t("lineupPngError")); } finally { URL.revokeObjectURL(url); }
  }

  const BTN = "flex h-10 min-w-0 items-center justify-center gap-2 rounded-xl border px-3 text-sm font-semibold transition disabled:opacity-50";
  const ROUND = "grid size-11 shrink-0 place-items-center rounded-full border border-white/10 bg-white/10 active:bg-white/20";
  const PILL = "h-12 rounded-full border border-[#14b57a] bg-[#079860] text-sm font-semibold text-white";
  const GHOST = `${BTN} border-line bg-surface hover:bg-surface-2`;
</script>

{#snippet icon(d: string)}<svg viewBox="0 0 24 24" class="size-5 shrink-0 lg:size-4" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d={d} /></svg>{/snippet}

{#snippet toggle(label: string, on: boolean, set: (v: boolean) => void)}
  <li>
    <button type="button" role="switch" aria-checked={on} class="flex min-h-11 w-full items-center justify-between gap-3 px-3.5 text-left transition hover:bg-surface-2" onclick={() => set(!on)}>
      <span class="text-sm font-medium">{label}</span>
      <span class="relative h-6 w-11 shrink-0 rounded-full transition {on ? 'bg-accent' : 'bg-line'}" aria-hidden="true"><span class="absolute top-0.5 size-5 rounded-full bg-white shadow transition-all {on ? 'left-[1.375rem]' : 'left-0.5'}"></span></span>
    </button>
  </li>
{/snippet}

{#snippet swatches(value: string, set: (c: string) => void)}
  <div class="mt-1.5 flex flex-wrap items-center gap-1.5" role="group" aria-label={t("lineupColor")}>
    {#each [...new Set([...colors.map((c) => c.toLowerCase()), ...PALETTE])] as c (c)}
      <button type="button" class="size-6 rounded-full border-2 transition {value.toLowerCase() === c ? 'border-accent ring-2 ring-accent/40' : 'border-line'}" style="background:{c}" aria-label={c} aria-pressed={value.toLowerCase() === c} onclick={() => set(c)}></button>
    {/each}
    <label class="relative grid size-6 cursor-pointer place-items-center overflow-hidden rounded-full border-2 border-line bg-surface text-lg font-bold leading-none text-muted" title={t("lineupCustomColor")}>
      <input type="color" class="absolute -inset-2 size-[200%] cursor-pointer opacity-0" {value} aria-label={t("lineupCustomColor")} oninput={(e) => set(e.currentTarget.value)} /><span aria-hidden="true">+</span>
    </label>
  </div>
{/snippet}

{#snippet slider(label: string, value: number, set: (v: number) => void)}
  <label class="mt-2 flex items-center gap-3 text-sm">
    <span class="w-24 shrink-0 text-muted">{label}</span>
    <input type="range" min="60" max="150" step="5" {value} class="min-w-0 flex-1 accent-accent" oninput={(e) => set(+e.currentTarget.value)} />
    <span class="w-11 shrink-0 text-right tabular-nums text-muted">{value}%</span>
  </label>
{/snippet}

{#snippet panel()}
  <Segmented class="sm:w-full! sm:[&>button]:flex-1" label={t("lineupPanel")} idPrefix="lup" value={tab} onselect={(k) => (tab = k)}
    items={[{ key: "formation", label: t("lineupTabFormation") }, { key: "style", label: t("lineupTabStyle") }, { key: "options", label: t("lineupTabOptions") }]} />

  <div class="card mt-2 p-3 lg:mt-3">
    {#if tab === "formation"}
      <div class="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-3" role="group" aria-label={t("lineupFormation")}>
        {#each FORMATION_NAMES as f (f)}
          <button type="button" class="min-h-10 whitespace-nowrap rounded-lg border px-1 text-[0.8125rem] font-semibold tabular-nums transition {lineup.formation === f ? 'border-accent bg-accent text-accent-fg' : 'border-line bg-surface hover:bg-surface-2'}" aria-pressed={lineup.formation === f} onclick={() => setFormation(f)}>{f}</button>
        {/each}
      </div>
      <div class="mt-3 flex flex-wrap gap-2">
        {#if !find}<button type="button" class="h-10 rounded-xl border border-line bg-surface px-3.5 text-sm font-semibold transition hover:bg-surface-2" onclick={autoFill}>{t("lineupAuto")}</button>{/if}
        <button type="button" class="h-10 rounded-xl border border-line bg-surface px-3.5 text-sm font-semibold text-warn transition hover:bg-surface-2 disabled:opacity-50" disabled={!filled} onclick={() => (lineup = cleared())}>{t("lineupClearAll")}</button>
      </div>
    {:else if tab === "style"}
      <p class="eyebrow">{t("lineupContent")}</p>
      <div class="mt-2 grid grid-cols-3 gap-2" role="group" aria-label={t("lineupContent")}>
        {#each DISPLAYS as d (d)}
          <button type="button" class="min-h-10 rounded-lg border px-1 text-xs font-semibold transition {lineup.display === d ? 'border-accent bg-accent text-accent-fg' : 'border-line bg-surface hover:bg-surface-2'}" aria-pressed={lineup.display === d} onclick={() => setDisplay(d)}>{t("disp_" + d)}</button>
        {/each}
      </div>
      {#if lineup.display === "photo"}<p class="mt-2 text-xs text-muted">{t("lineupPhotoNote")}</p>{/if}

      <details class="group mt-3 rounded-xl border border-line">
        <summary class="flex min-h-11 cursor-pointer list-none items-center justify-between px-3.5 text-sm font-semibold [&::-webkit-details-marker]:hidden">
          {t("lineupCustomize")}<svg viewBox="0 0 24 24" class="size-4 text-muted transition group-open:rotate-180" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
        </summary>
        <div class="border-t border-line/60 p-3.5 pt-1">
          <p class="eyebrow mt-2">{t("lineupMarker")}</p>
          <div class="mt-2 grid grid-cols-2 gap-2" role="group" aria-label={t("lineupMarker")}>
            {#each ["circle", "jersey"] as const as m (m)}
              <button type="button" class="min-h-10 rounded-lg border px-2 text-sm font-semibold transition disabled:opacity-40 {lineup.style.marker === m ? 'border-accent bg-accent text-accent-fg' : 'border-line bg-surface hover:bg-surface-2'}" aria-pressed={lineup.style.marker === m} disabled={m === "jersey" && lineup.display === "photo"} onclick={() => (lineup.style.marker = m)}>{t("mk_" + m)}</button>
            {/each}
          </div>
          {#if lineup.display === "photo"}<p class="mt-2 text-xs text-muted">{t("lineupJerseyPhoto")}</p>{/if}

          <p class="eyebrow mt-3">{t("lineupColor")}</p>
          {@render swatches(lineup.style.color, (c) => (lineup.style.color = c))}
          {#if lineup.style.marker === "jersey"}
            <p class="eyebrow mt-3">{t("lineupPattern")}</p>
            <div class="mt-2 grid grid-cols-4 gap-2" role="group" aria-label={t("lineupPattern")}>
              {#each PATTERNS as pt (pt)}
                <button type="button" class="min-h-9 rounded-lg border px-1 text-xs font-semibold transition {lineup.style.pattern === pt ? 'border-accent bg-accent text-accent-fg' : 'border-line bg-surface hover:bg-surface-2'}" aria-pressed={lineup.style.pattern === pt} onclick={() => (lineup.style.pattern = pt)}>{t("pt_" + pt)}</button>
              {/each}
            </div>
            {#if lineup.style.pattern !== "plain"}
              <p class="eyebrow mt-3">{t("lineupColor2")}</p>
              {@render swatches(lineup.style.color2, (c) => (lineup.style.color2 = c))}
            {/if}
          {/if}
          <p class="eyebrow mt-3">{t("lineupGkColor")}</p>
          {@render swatches(lineup.style.gk, (c) => (lineup.style.gk = c))}

          <p class="eyebrow mt-3">{t("lineupSizes")}</p>
          {@render slider(t("lineupSizeMarker"), lineup.style.size, (v) => (lineup.style.size = v))}
          {@render slider(t("lineupSizeLabel"), lineup.style.label, (v) => (lineup.style.label = v))}
          {@render slider(t("lineupSizeName"), lineup.style.name, (v) => (lineup.style.name = v))}
        </div>
      </details>
    {:else}
      <label class="eyebrow" for="lineup-title">{t("lineupTitleLabel")}</label>
      <input id="lineup-title" type="text" maxlength="40" class="mb-2.5 mt-1 h-10 w-full rounded-xl border border-line bg-bg px-3 text-base" placeholder={caption} bind:value={lineup.title} />
      <label class="eyebrow" for="lineup-subtitle">{t("lineupSubtitle")}</label>
      <input id="lineup-subtitle" type="text" maxlength="60" class="mb-3 mt-1 h-10 w-full rounded-xl border border-line bg-bg px-3 text-base" placeholder={t("lineupSubtitlePh")} bind:value={lineup.subtitle} />
      <div class="mb-3 grid grid-cols-3 gap-2" role="group" aria-label={t("lineupTag")}>
        {#each TAGS as g (g)}
          <button type="button" class="min-h-10 rounded-lg border px-1 text-xs font-semibold transition {lineup.tag === g ? 'border-accent bg-accent text-accent-fg' : 'border-line bg-surface hover:bg-surface-2'}" aria-pressed={lineup.tag === g} onclick={() => toggleTag(g)}>{t("tag_" + g)}</button>
        {/each}
      </div>
      <ul class="divide-y divide-line/40 overflow-hidden rounded-xl border border-line">
        {@render toggle(t("lineupShowFormation"), lineup.opts.formation, (v) => (lineup.opts.formation = v))}
        {#if logo}{@render toggle(t("lineupShowBadge"), lineup.opts.badge, (v) => (lineup.opts.badge = v))}{/if}
        {@render toggle(t("lineupShowPhotos"), lineup.display === "photo", (v) => setDisplay(v ? "photo" : find ? "initials" : "number"))}
        {@render toggle(t("lineupGkTop"), lineup.opts.gkTop, (v) => (lineup.opts.gkTop = v))}
      </ul>
    {/if}
  </div>
{/snippet}

<!-- Choix du joueur d'un poste : la liste de l'effectif (ou une recherche dans toute la base), avec le numéro libre quand il est choisi. -->
{#snippet picker()}
  {#if open !== null}
    <div class="flex items-center justify-between gap-3 px-4 pb-2 pt-3">
      <h2 class="min-w-0 truncate text-base font-bold">{t("lineupPick")} : {slotRole ? roleLabel(slotRole.role, app.lang) : ""} <span class="font-semibold tabular-nums text-muted">{filled}/{slots.length}</span></h2>
      <button type="button" class="grid size-10 shrink-0 place-items-center rounded-xl text-muted transition hover:bg-surface-2 hover:text-fg" aria-label={t("close")} onclick={closePicker}>
        <svg viewBox="0 0 24 24" class="size-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" /></svg>
      </button>
    </div>
    <div class="px-4 pb-2">
      <input type="search" class="h-11 w-full rounded-xl border border-line bg-bg px-3 text-base" placeholder={t("lineupSearch")} aria-label={t("lineupSearch")} bind:value={search} />
    </div>
    {#if lineup.display === "free"}
      <div class="flex items-center gap-3 px-4 pb-2">
        <label class="text-sm font-semibold text-muted" for="lineup-num">{t("lineupFreeNumber")}</label>
        <input id="lineup-num" type="number" min="0" max="99" inputmode="numeric" class="h-11 w-20 rounded-xl border border-line bg-bg px-3 text-base tabular-nums" placeholder={String(open + 1)}
          value={lineup.nums[open] ?? ""} oninput={(e) => { const n = parseInt(e.currentTarget.value, 10); const nums = [...lineup.nums]; nums[open!] = n >= 0 && n <= 99 ? n : null; lineup = { ...lineup, nums }; }} />
      </div>
    {/if}
    <ul class="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
      {#if lineup.players[open]}
        <li><button type="button" class="flex min-h-11 w-full items-center rounded-xl px-3 text-left text-sm font-semibold text-warn hover:bg-surface-2" onclick={() => assign(open!, null)}>{t("lineupRemove")}</button></li>
      {/if}
      {#each candidates as r (r.key)}
        {@const here = lineup.players[open] === r.key}
        <li>
          <button type="button" class="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-left hover:bg-surface-2 {here ? 'bg-accent-soft' : ''}" onclick={() => assign(open!, r.key as string)}>
            <span class="w-6 shrink-0 text-right text-sm tabular-nums text-muted">{r.shirt_number ?? ""}</span>
            <span class="min-w-0 flex-1 truncate font-medium">{r.player}{#if find && r.club}<span class="block truncate text-xs font-normal text-muted">{clubName(clubOf(r.club))}{r.last ? `, ${r.last}` : ""}</span>{/if}</span>
            {#if placed.has(r.key as string) && !here}<span class="shrink-0 text-xs text-muted">{t("lineupPlaced")}</span>{/if}
            <PosPill pos={r.position} small />
          </button>
        </li>
      {:else}
        <li class="px-3 py-4 text-sm text-muted">{find && search.trim().length < 2 ? t("lineupTypeName") : searching ? t("loading") : t("sqNoMatch")}</li>
      {/each}
    </ul>
  {/if}
{/snippet}

<svelte:window onkeydown={(e) => { if (e.key === "Escape" && open !== null) closePicker(); }} />

<p class="sr-only" role="status" aria-live="polite">{filled}/{slots.length}</p>

<div class={desktop ? "mt-4 grid grid-cols-[minmax(0,1fr)_20rem] items-start gap-6" : "lu-screen fixed inset-0 z-[55] flex flex-col gap-2 px-3 pb-[calc(env(safe-area-inset-bottom)+0.75rem)] pt-[calc(env(safe-area-inset-top)+0.5rem)] text-white"}>
  {#if !desktop}
    <header class="flex items-center gap-2">
      <button type="button" class={ROUND} aria-label={t("close")} onclick={onexit}>{@render icon("m6 6 12 12M18 6 6 18")}</button>
      <button type="button" class="flex h-11 min-w-0 flex-1 items-center gap-2.5 rounded-full bg-[#012f1d] pl-1.5 pr-4 text-left" aria-label={t("lineupRename")} onclick={() => { tab = "options"; settings = true; }}>
        <img class="size-8 shrink-0 rounded-full bg-white object-contain p-1" src={team?.image ?? `${import.meta.env.BASE_URL}logo.svg`} alt="" />
        <span class="min-w-0 leading-tight"><span class="block truncate text-sm font-bold">{lineup.title.trim() || team?.name || t("lineupName")}</span><span class="block truncate text-xs text-white/70">{t("lineupTitle")}</span></span>
      </button>
      {#if seasons.length && onseason}
        <select class="h-11 shrink-0 appearance-none rounded-full border border-white/10 bg-[#012f1d] px-3 text-center text-sm font-semibold tabular-nums" aria-label={t("seasonTab")} value={season} onchange={(e) => onseason(e.currentTarget.value)}>
          {#each seasons as s (s)}<option value={s} class="text-black">{s}</option>{/each}
        </select>
      {/if}
      <button type="button" class={ROUND} aria-label={t("lineupMenu")} aria-haspopup="dialog" onclick={() => (menu = true)}>{@render icon("M5 12h.01M12 12h.01M19 12h.01")}</button>
    </header>
  {/if}
  <div class={desktop ? "contents" : "flex min-h-0 flex-1 items-center justify-center"} bind:clientWidth={areaW} bind:clientHeight={areaH}>
  <div bind:this={pitchBox} bind:clientWidth={pitchPx} class="relative mx-auto aspect-[68/105] shrink-0 transition-transform duration-200 motion-reduce:transition-none lg:mx-0 lg:w-[min(100%,calc((100dvh-18rem)*0.6476))] lg:min-w-72 {shift ? 'z-[60]' : ''}" style="{desktop ? '' : `width:${Math.min(areaW, areaH * (W / H))}px;`}{shift ? `transform: translateY(-${shift}px)` : ''}">
    <svg bind:this={svg} viewBox="0 0 {W} {H}" class="block size-full {desktop ? 'rounded-2xl' : ''}" role="group" aria-label={t("lineupPitch")} font-family="-apple-system, BlinkMacSystemFont, system-ui, 'Segoe UI', Roboto, sans-serif">
      {#if desktop}
      <rect width={W} height={H} fill="#2f7d4a" />
      {#each [0, 1, 2, 3, 4, 5, 6] as i (i)}<polygon points={pts(rect(0, i * 15, W, 7.5))} fill="#fff" fill-opacity="0.05" />{/each}
      <g fill="none" stroke="#fff" stroke-opacity="0.7" stroke-width="0.35" stroke-linejoin="round">
        <polygon points={pts(rect(1, 1, W - 2, H - 2))} />
        <polyline points={pts([[1, H / 2], [W - 1, H / 2]])} />
        <polygon points={pts(circle(W / 2, H / 2, 9.15))} />
        <polygon points={pts(rect(W / 2 - 20.16, 1, 40.32, 16.5))} /><polygon points={pts(rect(W / 2 - 9.16, 1, 18.32, 5.5))} />
        <polygon points={pts(rect(W / 2 - 20.16, H - 17.5, 40.32, 16.5))} /><polygon points={pts(rect(W / 2 - 9.16, H - 6.5, 18.32, 5.5))} />
      </g>
      {:else}
      <rect x="0.25" y="0.25" width={W - 0.5} height={H - 0.5} rx="4.9" fill="#00925b" stroke="#0e9e68" stroke-width="0.5" />
      <g fill="none" stroke="#0e9e68" stroke-width="0.65">
        <path d="M0.5 {H / 2}H{W - 0.5}" />
        <circle cx={W / 2} cy={H / 2} r="8.2" />
        {#each [0, 180] as turn (turn)}
          <path transform="rotate({turn} {W / 2} {H / 2})" d="M{W / 2 - 17} 0.5V12.4q0 1.5 1.5 1.5h31q1.5 0 1.5 -1.5V0.5 M{W / 2 - 7.7} 0.5V5.5q0 1.5 1.5 1.5h12.4q1.5 0 1.5 -1.5V0.5 M{W / 2 - 6.4} 13.9a8.2 8.2 0 0 0 12.8 0" />
        {/each}
      </g>
      {/if}
      {#if logo && lineup.opts.badge}
        <circle cx="8.5" cy="8.5" r="6.2" fill="#fff" fill-opacity="0.92" />
        <image data-logo href={logo} x="4.5" y="4.5" width="8" height="8" preserveAspectRatio="xMidYMid meet" />
      {/if}
      <g stroke={desktop ? "#14532d" : "none"} stroke-width="7" paint-order="stroke" stroke-linejoin="round" text-anchor="end">
        <text transform="translate({W - 3} 5) scale(0.1)" font-size="26" font-weight="800" fill="#fff">{heading}</text>
        {#if lineup.subtitle.trim()}<text transform="translate({W - 3} 8.2) scale(0.1)" font-size="21" fill="#fff">{lineup.subtitle.trim()}</text>{/if}
        {#if lineup.opts.formation}<text transform="translate({W - 3} {lineup.subtitle.trim() ? 11.2 : 8.2}) scale(0.1)" font-size="21" fill="#fff">{lineup.formation}</text>{/if}
      </g>
      <text bind:this={probe} data-ui aria-hidden="true" x="0" y="0" font-size="100" font-weight={desktop ? 800 : 500} visibility="hidden"> </text>
      <!-- œuf de Pâques : trois clics sur le rond central -->
      <circle data-ui cx={W / 2} cy={H / 2} r="8.5" fill="transparent" role="presentation" onclick={centreTap} />
      {#each slots as s, i (i)}
        {@const p = at(s)}
        {@const r = lineup.players[i] ? byKey.get(lineup.players[i]!) : null}
        <g role="button" tabindex="0" class="cursor-pointer outline-none [&:focus-visible_.lu-hit]:stroke-[#ffd54a] [&:focus-visible_.lu-hit]:stroke-[0.7]" aria-label="{roleLabel(s.role, app.lang)} — {r ? r.player : t('lineupEmpty')}" aria-pressed={open === i}
          onclick={() => (open = i)} onkeydown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open = i; } }}>
          <!-- zone de tap de 44 px minimum (≈ 6,4 unités de rayon sur un terrain de téléphone), visible au clavier par son contour -->
          <circle data-ui class="lu-hit" cx={p.x} cy={p.y} r="6.4" fill="#000" fill-opacity="0" stroke="transparent" />
          {#if open === i && isCards}<rect data-ui x={p.x - CW / 2 - 0.9} y={p.y - CH / 2 - 0.9} width={CW + 1.8} height={CH + 1.8} rx="1.6" fill="#ffd54a" fill-opacity="0.18" stroke="#ffd54a" stroke-width="0.7" />{/if}
          {#if open === i && !isCards}<circle data-ui cx={p.x} cy={p.y} r={(isJersey ? R * 1.15 : R) * ms + 1.2} fill="#ffd54a" fill-opacity="0.18" stroke="#ffd54a" stroke-width="0.7" />{/if}
          {#if r && isCards}
            <!-- la carte est posée par-dessus (voir plus bas) : le terrain ne garde que la zone de tap -->
          {:else if r}
            {@const txt = badge(i, r)}
            {@const gk = s.line === "GK"}
            {@const col = gk ? lineup.style.gk : lineup.style.color}
            {#if isJersey}
              <g transform="translate({p.x} {p.y}) scale({R * 1.15 * ms})">
                <clipPath id="lu-jc-{i}"><path d={JERSEY} /></clipPath>
                <g clip-path="url(#lu-jc-{i})">
                  <rect x="-1" y="-1" width="2" height="2" fill={col} />
                  {#if !gk && lineup.style.pattern === "halves"}<rect x="0" y="-1" width="1" height="2" fill={lineup.style.color2} />{/if}
                  {#if !gk && lineup.style.pattern === "stripes"}{#each [1, 3] as b (b)}<rect x={-1 + b * 0.4} y="-1" width="0.4" height="2" fill={lineup.style.color2} />{/each}{/if}
                  {#if !gk && lineup.style.pattern === "hoops"}{#each [1, 3] as b (b)}<rect x="-1" y={-1 + b * 0.4} width="2" height="0.4" fill={lineup.style.color2} />{/each}{/if}
                </g>
                <path d={JERSEY} fill="none" stroke="#111827" stroke-width="0.09" stroke-linejoin="round" />
                {#if txt}{@const fs = fitJersey(txt, ls)}<text x="0" y={0.22 + fs * 0.36} text-anchor="middle" font-size={fs} font-weight="800" fill={ink(col)} stroke={ink(col) === "#ffffff" ? "#111827" : "#ffffff"} stroke-width="0.07" paint-order="stroke">{txt}</text>{/if}
              </g>
            {:else}
              {@const plain = !desktop && lineup.display === "photo"}
              <circle cx={p.x} cy={p.y} r={R * ms} fill={plain ? "#e8e8e8" : col} stroke={plain ? "none" : "#14532d"} stroke-width="0.5" />
              {#if txt}{@const fs = fitCircle(txt, ms, ls)}<text x={p.x} y={p.y + fs * 0.36} text-anchor="middle" font-size={fs} font-weight="800" fill={plain ? "#3a3a3c" : ink(col)}>{txt}</text>{/if}
            {/if}
            {#if photoOf(i)}
              <clipPath data-ext id="lu-clip-{i}"><circle cx={p.x} cy={p.y} r={R * ms - 0.25} /></clipPath>
              <image data-photo={i} href={photoOf(i)} x={p.x - (R * ms - 0.25) * Z} y={p.y - (R * ms - 0.25)} width={(R * ms - 0.25) * 2 * Z} height={(R * ms - 0.25) * 2 * Z} preserveAspectRatio="xMidYMin slice" clip-path="url(#lu-clip-{i})" />
            {/if}
            {@const pl = plates[i]}
            {#if desktop}<rect x={pl.x0} y={pl.y0} width={pl.w} height={pl.h} rx={pl.h / 2} fill="#101a14" fill-opacity="0.9" />{/if}
            {#if desktop}
              <text x={pl.tx} y={pl.ty} text-anchor="middle" font-size={pl.fs} font-weight="800" fill="#fff">{pl.label}</text>
            {:else}
              <text transform="translate({pl.tx} {pl.ty}) scale({1 / k})" text-anchor="middle" font-size={pl.fs * k} font-weight="500" fill="#fff">{pl.label}</text>
            {/if}
            {@const tag = tagOf(i)}
            {#if tag}
              {@const g = tagAt(i)}
              {#if tag.text}
                <rect x={g.x - g.r * 1.35} y={g.y - g.r} width={g.r * 2.7} height={g.r * 2} rx={g.r} fill="#fff" />
                <text transform="translate({g.x} {g.y + g.r * 0.48}) scale({1 / k})" text-anchor="middle" font-size={g.r * 1.35 * k} font-weight="700" fill="#1c1c1e">{tag.text}</text>
              {:else}
                <circle cx={g.x} cy={g.y} r={g.r} fill="#fff" />
                <image data-tag href={tag.image} x={g.x - g.r * 0.72} y={g.y - g.r * 0.72} width={g.r * 1.44} height={g.r * 1.44} preserveAspectRatio="xMidYMid meet" />
              {/if}
            {/if}
          {:else if !desktop}
            <circle cx={p.x} cy={p.y} r={R * ms} fill="#000" fill-opacity="0.12" stroke="#8fe0a4" stroke-opacity="0.8" stroke-width="0.35" />
            <path d={SHADOW} transform="translate({p.x} {p.y}) scale({ms})" fill="#fff" fill-opacity="0.18" />
            <circle data-ui cx={p.x + R * ms * 0.75} cy={p.y + R * ms * 0.75} r={R * ms * 0.36} fill="#fff" />
            <path data-ui d="M{p.x + R * ms * 0.75 - 0.7} {p.y + R * ms * 0.75}h1.4M{p.x + R * ms * 0.75} {p.y + R * ms * 0.75 - 0.7}v1.4" stroke="#00925b" stroke-width="0.45" stroke-linecap="round" />
          {:else}
            <circle cx={p.x} cy={p.y} r={R * ms} fill="#000" fill-opacity="0.25" stroke="#fff" stroke-opacity="0.9" stroke-width="0.4" stroke-dasharray="1.2 0.9" />
            <path d="M{p.x - ms} {p.y}h{2 * ms}M{p.x} {p.y - ms}v{2 * ms}" stroke="#fff" stroke-width="0.6" stroke-linecap="round" />
            <text x={p.x} y={p.y + R * ms + 0.8 + Math.max(1.9, minU)} text-anchor="middle" font-size={Math.max(1.9, minU)} font-weight="700" fill="#fff" stroke="#14532d" stroke-width="0.5" paint-order="stroke">{roleLabel(s.role, app.lang)}</text>
          {/if}
        </g>
      {/each}
    </svg>

    <!-- Mode cartes : les vraies cartes de joueur (PlayerCard), posées à la place des ronds ; les clics passent au terrain dessous -->
    {#if isCards}
      <div class="pointer-events-none absolute inset-0">
        {#each slots as s, i (i)}
          {@const k = lineup.players[i]}
          {@const r = k ? byKey.get(k) : null}
          {#if r && k && ratings[k]}
            {@const p = at(s)}
            <div class="absolute" style:left="{(p.x / W) * 100}%" style:top="{(p.y / H) * 100}%" style:width="0" style:height="0" data-card={i}>
              <div style:position="absolute" style:left="{-(CW / W) * pitchPx / 2}px" style:top="{-(CH / H) * pitchPx / 2}px" style:width="{(CW / W) * pitchPx}px" style:height="{(CH / H) * pitchPx}px">
                <PlayerCard bare big scale={(CW / W) * pitchPx / 300} pkey={k} name={String(r.player)} flag={(r.nat_flag as string | null) ?? null} photo={photos[k] || null} club={r.club ? clubOf(String(r.club)) : null} data={ratings[k]} />
              </div>
            </div>
          {/if}
        {/each}
      </div>
    {/if}

    <!-- Terrain vide : dire quoi faire, et offrir le raccourci -->
    {#if filled === 0 && open === null}
      <div class="pointer-events-none absolute left-1/2 top-1/2 flex w-max max-w-[calc(100%-1.5rem)] -translate-x-1/2 -translate-y-1/2 items-center justify-center gap-3 rounded-2xl bg-bg/95 px-3 py-2 text-fg shadow-lg">
        <p class="min-w-0 text-xs font-semibold leading-snug">{t("lineupEmptyHint")}</p>
        {#if !find}<button type="button" class="pointer-events-auto h-9 shrink-0 rounded-xl bg-accent px-3 text-xs font-bold text-accent-fg transition hover:opacity-90" onclick={autoFill}>{t("lineupAuto")}</button>{/if}
      </div>
    {/if}
  </div>

  </div>

  {#if desktop}
    <div class="min-w-0">
      {#if open !== null}
        <div class="card flex max-h-[calc(100dvh-14rem)] min-h-64 flex-col overflow-hidden text-fg">{@render picker()}</div>
      {:else}
        {@render panel()}
      {/if}
      <div class="mt-3 flex flex-wrap items-center gap-2">
        <button type="button" class="{BTN} basis-full border-accent bg-accent font-bold text-accent-fg hover:opacity-90 disabled:border-line disabled:bg-surface-2 disabled:text-muted disabled:opacity-100" disabled={!filled} onclick={share}>{@render icon("M12 16V4m0 0-4 4m4-4 4 4M5 14v5h14v-5")}<span>{t("lineupShare")}</span></button>
        <button type="button" class={GHOST} disabled={!filled} onclick={exportPng}>{@render icon("M4 5h16v14H4zM4 15l5-5 4 4 3-3 4 4")}<span>{t("lineupPng")}</span></button>
        <button type="button" class={GHOST} disabled={!past.length} onclick={undo} aria-label={t("lineupUndo")}>{@render icon("M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3")}</button>
        <button type="button" class={GHOST} disabled={!future.length} onclick={redo} aria-label={t("lineupRedo")}>{@render icon("m15 14 5-5-5-5M20 9H10a6 6 0 0 0 0 12h3")}</button>
        <span class="ml-auto text-sm tabular-nums text-muted">{filled}/{slots.length}</span>
      </div>
      <p class="mt-2 text-xs text-muted">{t("lineupNote")}</p>
    </div>
  {:else}
    {#if filled}
      <div class="flex justify-center gap-1.5 rounded-full bg-[#0e9e68] p-1.5" role="group" aria-label={t("lineupTag")}>
        {#each TAGS as g (g)}
          <button type="button" class="h-9 flex-1 rounded-full text-sm font-semibold transition {lineup.tag === g ? 'bg-[#eaf3f1] text-[#00805a]' : 'bg-[#04935c] text-white'}" aria-pressed={lineup.tag === g} onclick={() => toggleTag(g)}>{t("tag_" + g)}</button>
        {/each}
      </div>
    {/if}
    <div class="flex items-center justify-between gap-2">
      {@render pick(t("lineupFormation"), lineup.formation, FORMATION_NAMES.map((f) => [f, f]), setFormation, "w-[6.25rem] shrink-0")}
      {@render pick(t("lineupContent"), lineup.display, DISPLAYS.map((d) => [d, t("disp_" + d)]), (d) => setDisplay(d as Display), "min-w-0 flex-1")}
      {#if team}
        <div class="{PILL} flex shrink-0 items-center gap-1 pl-2 pr-1">
          <button type="button" class="grid size-9 place-items-center" aria-label={t("lineupPrefill")} onclick={onprefill}><img class="size-7 rounded-full bg-white object-contain p-0.5" src={team.image ?? `${import.meta.env.BASE_URL}logo.svg`} alt="" /></button>
          <button type="button" class="grid size-9 place-items-center" aria-label={t("lineupUnfill")} onclick={onunfill}>{@render icon("m6 6 12 12M18 6 6 18")}</button>
        </div>
      {:else}
        <button type="button" class="{PILL} flex shrink-0 items-center gap-1.5 px-3" aria-label={t("lineupPrefill")} onclick={onprefill}>{t("lineupPrefillShort")}{@render icon("M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6z")}</button>
      {/if}
    </div>
  {/if}
</div>

{#snippet pick(label: string, value: string, options: string[][], set: (v: string) => void, size: string)}
  <label class="relative {size}">
    <span class="sr-only">{label}</span>
    <select class="{PILL} w-full appearance-none truncate pl-3 pr-7 tabular-nums" {value} onchange={(e) => set(e.currentTarget.value)}>
      {#each options as [v, text] (v)}<option value={v} class="text-black">{text}</option>{/each}
    </select>
    <svg viewBox="0 0 24 24" class="pointer-events-none absolute right-2.5 top-1/2 size-3.5 -translate-y-1/2" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
  </label>
{/snippet}

<Sheet open={menu && !desktop} onclose={() => (menu = false)} title={t("lineupMenu")}>
  <ul class="px-3">
    {#each [
      { label: t("lineupShare"), off: !filled, run: share },
      { label: t("lineupPng"), off: !filled, run: exportPng },
      { label: t("lineupUndo"), off: !past.length, run: undo },
      { label: t("lineupRedo"), off: !future.length, run: redo },
      { label: t("lineupSettings"), off: false, run: () => (settings = true) },
      { label: t("lineupClearAll"), off: !filled, run: () => (lineup = cleared()) },
    ] as a (a.label)}
      <li><button type="button" class="flex min-h-12 w-full items-center rounded-xl px-3 text-left font-semibold transition hover:bg-surface-2 disabled:opacity-40" disabled={a.off} onclick={() => { menu = false; a.run(); }}>{a.label}</button></li>
    {/each}
  </ul>
</Sheet>

<!-- Téléphone : réglages dans une feuille ; choix du joueur dans un tiroir bas qui laisse le terrain visible -->
<Sheet open={settings && !desktop} onclose={() => (settings = false)} title={t("lineupPanel")}>
  <div class="overflow-y-auto px-5 pb-5">
    {@render panel()}
  </div>
</Sheet>

<Sheet open={shot !== null} onclose={closeShot} title={t("lineupSaveTitle")}>
  {#if shot}
    <div class="overflow-y-auto px-5 pb-5">
      <img src={shot.url} alt={heading} class="mx-auto max-h-[44dvh] w-auto rounded-xl border border-line" />
      <button type="button" class="mt-3 h-12 w-full rounded-xl bg-accent px-4 text-base font-bold text-accent-fg transition hover:opacity-90" onclick={saveToPhotos}>{t("lineupSavePhotos")}</button>
      <p class="mt-2 text-xs text-muted">{t("lineupSaveHint")}</p>
    </div>
  {/if}
</Sheet>

{#if open !== null && !desktop}
  <div class="fixed inset-x-0 bottom-0 z-[70] flex h-[44dvh] flex-col rounded-t-3xl border border-line bg-surface text-fg pb-[env(safe-area-inset-bottom)] shadow-2xl" role="region" aria-label={t("lineupPick")}>
    {@render picker()}
  </div>
{/if}

<style>
  .lu-screen { background: linear-gradient(#002c1c 5%, #00925b 48%); }
</style>
