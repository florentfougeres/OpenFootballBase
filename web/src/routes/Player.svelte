<script lang="ts">
  import { tripleTap } from "../lib/triple";
  import NotFound from "../components/NotFound.svelte";
  import { app, href, enc, page, route, t, type Row } from "../lib/app.svelte";
  import { q } from "../lib/db";
  import { resource } from "../lib/resource.svelte";
  import { ageAt, clubName, clubOf, isOngoing, natLabel as libNatLabel, nationalTeam, wikiUrl, loanClub, kitColours, seniorTeam } from "../lib/format";
  import { fold } from "../lib/fold";
  import Badge from "../components/Badge.svelte";
  import Crumbs from "../components/Crumbs.svelte";
  import ErrorBox from "../components/ErrorBox.svelte";
  import Flag from "../components/Flag.svelte";
  import FollowButton from "../components/FollowButton.svelte";
  import ShareButton from "../components/ShareButton.svelte";
  import { pageLink } from "../lib/share";
  import Segmented from "../components/Segmented.svelte";
  import Logo from "../components/Logo.svelte";
  import PlayerHonours from "../components/PlayerHonours.svelte";
  import CareerList from "../components/CareerList.svelte";
  import ClubsMap, { type MapStop } from "../components/ClubsMap.svelte";
  import CoachCareer from "../components/CoachCareer.svelte";
  import { coachData, currentJob } from "../lib/coach";
  import PlayerCard from "../components/PlayerCard.svelte";
  import PlayerNow from "../components/PlayerNow.svelte";
  import PlayerStats from "../components/PlayerStats.svelte";
  import PlayerValue from "../components/PlayerValue.svelte";
  import PlayerTransfers from "../components/PlayerTransfers.svelte";
  import Spinner from "../components/Spinner.svelte";
  import ViewToggle from "../components/ViewToggle.svelte";
  import WikiButton from "../components/WikiButton.svelte";

  let { key }: { key: string } = $props();
  // Une photo supprimée de Wikimedia depuis la publication des données ne s'affiche pas : on la retire plutôt que d'afficher une image cassée et sa légende.
  let photoFailed = $state(false);
  $effect(() => { key; photoFailed = false; });

  const res = resource(async () => {
    const [p] = await q(`SELECT any_value(player) AS name, any_value(player_qid) AS qid, any_value(link_title) AS link_title,
        arg_max(nat_flag, season) AS flag, arg_max(nationality, season) AS nat,
        arg_max(club, season || CASE WHEN stint = 'loan_out' THEN '0' ELSE '1' END) AS club, max(season) AS last, arg_max(position, season) AS pos, arg_max(shirt_number, season) AS num, (SELECT max(season) FROM squad) AS latest FROM squad WHERE COALESCE(player_qid, 'name:' || player) = ?`, [key]);
    if (!p || !p.name) return null;
    let birth: any = null;
    if (p.qid && app.has.birth) birth = (await q(`SELECT birth_date, precision FROM birth WHERE player_qid = ?`, [p.qid]))[0] ?? null;
    const career = app.has.career ? await q(`SELECT c.seq, c.start_year, c.end_year, c.years_raw, c.club_name, c.club_link, c.loan, c.apps, c.goals, c.source_title, w.wikidata_qid AS club_qid, w.logo_url AS club_logo, w.colors_hex AS club_colors, w.lat AS club_lat, w.lon AS club_lon
        FROM career c LEFT JOIN club w ON ${app.careerHasClubQid ? "w.wikidata_qid = c.club_qid" : "w.wikipedia_title = c.club_link"} WHERE COALESCE(c.player_qid, 'name:' || c.player) = ? ORDER BY c.seq`, [key]) : [];
    let profile: any = app.has.player_profile
      ? (await q(`SELECT full_name, birth_place, height_cm, photo_caption, photo_url, photo_page, photo_license, photo_author FROM player_profile
          WHERE COALESCE(player_qid, 'name:' || player) = ?`, [key]))[0] ?? null : null;
    if (p.qid && app.has.player_openfootball) {                    // taille et lieu de naissance que Wikipedia n'a pas (OpenFootball, relié par nom + date de naissance)
      const o = (await q(`SELECT height_cm, birth_place FROM player_openfootball WHERE player_qid = ?`, [p.qid]))[0];
      if (o) profile = { ...(profile ?? {}), birth_place: profile?.birth_place ?? o.birth_place, height_cm: profile?.height_cm ?? o.height_cm };
    }
    // La page de la sélection (`national_team_alias`), quand elle en a une : les équipes de jeunes n'en ont pas.
    const page = (rows: Row[], aliases: Map<unknown, unknown>) => rows.map((r): Row => ({ ...r, team_page: aliases.get(r.team_link) ?? null }));
    const national = app.has.national ? await q(`SELECT years_raw, team_name, team_link, caps, goals FROM national
        WHERE COALESCE(player_qid, 'name:' || player) = ? ORDER BY seq`, [key]) : [];
    const ids = p.qid && app.has.player_external_id ? (await q(`SELECT transfermarkt_id, fbref_id FROM player_external_id WHERE player_qid = ?`, [p.qid]))[0] : null;
    const external = [
      ids?.transfermarkt_id && ["Transfermarkt", `https://www.transfermarkt.com/-/profil/spieler/${enc(ids.transfermarkt_id)}`],
      ids?.fbref_id && ["FBref", `https://fbref.com/en/players/${enc(ids.fbref_id)}/`],
    ].filter(Boolean) as [string, string][];
    const statClub = app.has.stat_club ? await q(`SELECT c.seq, c.club, c.club_link, c.club_qid, w.logo_url AS club_logo, w.colors_hex AS club_colors, c.season, c.division,
        c.competition_group, c.apps, c.goals, c.assists FROM stat_club c LEFT JOIN club w ON w.wikidata_qid = c.club_qid
        WHERE COALESCE(c.player_qid, 'name:' || c.player) = ? ORDER BY c.seq`, [key]) : [];
    const statNat = app.has.stat_national ? await q(`SELECT seq, team, team_link, year, competition_group, apps, goals FROM stat_national
        WHERE COALESCE(player_qid, 'name:' || player) = ? ORDER BY seq`, [key]) : [];
    const links = [...new Set([...national, ...statNat].map((r) => r.team_link).filter(Boolean))] as string[];
    const aliases = new Map(app.has.national_team_alias && links.length
      ? (await q(`SELECT alias, title FROM national_team_alias WHERE alias IN (${links.map(() => "?").join(",")})`, links)).map((r) => [r.alias, r.title]) : []);
    const statSources = statClub.length && app.has.stat_source ? await q(`SELECT * FROM stat_source WHERE COALESCE(player_qid, 'name:' || player) = ?`, [key]) : [];
    const urls: Record<string, string> = {};
    if (p.qid && app.has.entity_wiki) for (const r of await q(`SELECT lang, title FROM entity_wiki WHERE qid = ?`, [p.qid])) urls[r.lang] = wikiUrl(r.lang, r.title);
    if (!urls.en && p.link_title) urls.en = wikiUrl("en", p.link_title);
    const coach = p.qid ? await coachData(p.qid) : null;                    // il est aussi entraîneur : une seule fiche
    if (coach && !profile?.photo_url && app.has.coach_profile) {            // pas de photo de joueur : celle de sa fiche d'entraîneur
      const c = (await q(`SELECT * FROM coach_profile WHERE coach_qid = ?`, [p.qid]))[0];
      if (c?.photo_url) profile = { ...(profile ?? {}), photo_url: c.photo_url, photo_page: c.photo_page, photo_license: c.photo_license, photo_author: c.photo_author };
    }
    // Indice de valeur (bêta) : une ligne par saison, absent pour un joueur sans match de club depuis 2000-01.
    const value = app.has.player_value ? await q(`SELECT season, value_index, value_eur, age, apps_recent, goals_recent FROM player_value WHERE COALESCE(player_qid, 'name:' || player) = ? ORDER BY season`, [key]) : [];
    // Transferts lus dans les listes de Wikipédia (avec leur prix quand la page en donne un) : un bloc sous le parcours, absent pour un joueur qu'elles ne citent pas.
    const transfers = app.has.transfer ? await q(`SELECT season, transfer_window, kind, moved_on, from_club, from_club_key, to_club, to_club_key, fee_kind, fee_amount, fee_currency, fee_eur
      FROM transfer WHERE COALESCE(player_qid, 'name:' || player) = ? AND from_club IS DISTINCT FROM to_club AND (from_club_key IS NULL OR from_club_key <> to_club_key) ORDER BY season, moved_on NULLS LAST, from_club`, [key]) : [];
    return { p, birth, profile, career, national: page(national, aliases), statClub, statNat: page(statNat, aliases), statSources, urls, coach, external, value, transfers };
  });
  const d = $derived(res.data);
  const statRows = $derived((d?.statClub ?? []).map((r: any) => ({ ...r, club: loanClub(String(r.club ?? ""), t("loanTag")) })));
  $effect(() => { page.name = d?.p?.name ?? null; return () => { page.name = null; }; });         // titre de l'onglet : le nom du joueur
  $effect(() => { d?.profile?.photo_url; tallPhoto = false; });       // chaque photo est mesurée à son chargement : pas d'héritage de la fiche précédente
  let tallPhoto = $state(false);        // photo d'infobox en pied : plus haute que 1,45 fois sa largeur (le cadre est à 1,25)

  // Nationalité : nom du pays dans la langue de l'app quand le drapeau est un code ISO (sinon le texte publié).
  const natLabel = $derived(d?.p.flag ? libNatLabel(d.p.flag, d.p.nat ?? "") : d?.p.nat ?? "");
  // En-tête : l'âge (« 39 ans »), ou l'année de naissance quand le jour n'est pas connu ; la date complète est dans le profil.
  const bornShort = $derived.by(() => {
    const b = d?.birth;
    if (!b) return "";
    if (b.precision < 11) return `${t("bornIn")} ${new Date(b.birth_date + "T00:00:00").getFullYear()}`;
    const n = new Date();
    return `${ageAt(b.birth_date, n.getFullYear(), n.getMonth() + 1, n.getDate())} ${t("yearsOld")}`;
  });
  const heightText = $derived(d?.profile?.height_cm ? `${(d.profile.height_cm / 100).toLocaleString(app.lang, { minimumFractionDigits: 2 })} m` : "");
  // Les faits d'un coup d'œil sous l'en-tête : naissance, taille, numéro et poste (ceux de la dernière saison listée, donnés comme actuels seulement s'ils le sont), lieu de naissance. Pays et âge sont dans l'en-tête.
  const facts = $derived.by(() => {
    if (!d) return [] as { k: string; label: string; value: string; sub?: string; flag?: string | null; accent?: boolean }[];
    const out: { k: string; label: string; value: string; sub?: string; flag?: string | null; accent?: boolean }[] = [];
    const b = d.birth;
    if (b) {
      const day = new Date(b.birth_date + "T00:00:00");
      out.push({ k: "born", label: t("coachBorn"), value: b.precision >= 11 ? day.toLocaleDateString(app.lang, { day: "numeric", month: "long", year: "numeric" }) : String(day.getFullYear()) });
    }
    if (d.profile?.height_cm) out.push({ k: "h", label: t("heightLabel"), value: heightText });
    const now = d.p.last === d.p.latest;
    if (now && d.p.num) out.push({ k: "num", label: t("factNumber"), value: String(d.p.num) });
    if (d.p.pos) out.push({ k: "pos", label: t("position"), value: t("pos1_" + d.p.pos) });
    if (d.profile?.birth_place) out.push({ k: "bp", label: t("birthPlace"), value: birthPlace(d.profile.birth_place) });
    // Carrière = clubs + sélection A ; le détail dessous explique l'écart avec l'onglet Statistiques, qui ne compte que les clubs.
    if (totals) {
      const split = (c: number, n: number) => (totals.hasNat ? `${c} ${t("sumClubs").toLowerCase()} + ${n} ${t("sumNat").toLowerCase()}` : undefined);
      out.unshift({ k: "goals", label: t("sumGoals"), value: String(totals.goals), sub: split(totals.clubGoals, totals.natGoals), accent: true });
      out.unshift({ k: "apps", label: t("sumApps"), value: String(totals.apps), sub: split(totals.clubApps, totals.natApps), accent: true });
    }
    return out;
  });
  /** « Casablanca, Morocco » : la source est en anglais, le pays final est écrit dans la langue de l'application. */
  function birthPlace(place: string): string {
    const parts = place.split(", ");
    const country = nationalTeam(parts[parts.length - 1]);
    if (country.flag) parts[parts.length - 1] = country.name;
    return parts.join(", ");
  }
  // Le club sous le nom. Il n'est donné comme actuel que s'il l'est : l'effectif de la saison en cours, ou un passage que la carrière dit en cours.
  // Sinon c'est le dernier club connu, daté : nos effectifs ne couvrent pas tous les championnats, le dernier d'entre eux peut être vieux de dix ans.
  const home = $derived.by(() => {
    if (!d) return null;
    const squad = d.p.club ? clubOf(d.p.club) : null;
    const fromSquad = (note: string, when: string) => squad && { name: clubName(squad), club: squad, to: href("club", squad.wikidata_qid || enc(d.p.club)), note, when };
    if (d.p.last === d.p.latest) return fromSquad("", "");
    const fromCareer = (r: any, note: string, when: string) => ({ name: r.club_name as string, club: { logo_url: r.club_logo, colors_hex: r.club_colors, club_name: r.club_name },
      to: r.club_qid ? href("club", r.club_qid) : null, note, when });
    const open = d.career.filter((r: any) => isOngoing(r.years_raw));
    if (open.length) return fromCareer(open[open.length - 1], "", "");
    const end = (r: any) => Number(r.end_year ?? r.start_year ?? 0);
    const last = d.career.reduce((a: any, r: any) => (!a || end(r) >= end(a) ? r : a), null as any);
    // La carrière prime si elle va au moins aussi loin que le dernier effectif.
    if (last && end(last) >= Number(String(d.p.last).slice(0, 4))) return fromCareer(last, t("lastClubKnown"), String(end(last)));
    return fromSquad(t("lastSquadKnown"), String(d.p.last));
  });
  const tripleCard = tripleTap(() => setTab("card"));
  // Club de la carte : le club actuel ou le dernier connu ; à défaut (joueur retiré sans effectif), le dernier club des statistiques puis de la carrière.
  // Sans logo, le composant Logo dessine un écusson aux couleurs et initiales du club.
  const cardClub = $derived.by(() => {
    const c: Row | null = (home?.club as Row | undefined) ?? null;
    if (c) return c;
    const row = [...(d?.statClub ?? [])].reverse().find((r: any) => r.club) ?? [...(d?.career ?? [])].reverse().find((r: any) => r.club_name);
    return row ? { logo_url: row.club_logo, colors_hex: row.club_colors, club_name: row.club ?? row.club_name } : null;
  });
  // Les couleurs du club seulement s'il est l'actuel : un dernier club connu (daté) ou un joueur devenu entraîneur ont un en-tête neutre.
  const kit = $derived(kitColours(home && !home.note && !(d?.coach && currentJob(d.coach) && d.p.last !== d.p.latest) ? home.club.colors_hex ?? null : null));
  const followItem = $derived({ kind: "player" as const, id: key, label: d?.p.name ?? "", sub: natLabel, path: `player/${enc(key)}` });
  const shareUrl = $derived(pageLink(/^Q\d+$/.test(key) ? `p/${key}.html` : null, `player/${enc(key)}`));
  // Wikipédia (dans la langue de l'application, sinon en anglais, qui est alors dit), puis Transfermarkt et FBref.
  const links = $derived.by<[string, string][]>(() => {
    const urls = d?.urls ?? {};
    const lang = urls[app.lang] ? app.lang : urls.en ? "en" : Object.keys(urls)[0];
    const wiki: [string, string][] = lang ? [[`${app.lang === "fr" ? "Wikipédia" : "Wikipedia"}${lang === app.lang ? "" : ` ${lang.toUpperCase()}`}`, urls[lang]]] : [];
    return [...wiki, ...(d?.external ?? [])];
  });
  // Sélection A uniquement (les équipes de jeunes ont leurs propres lignes dans le tableau).
  const senior = $derived(d?.national.find((r) => !/\bU\d{2}\b|under/i.test(r.team_name)) ?? null);
  // Frise : une barre par passage, positionnée sur l'axe des années ; les passages simultanés (prêt, équipe réserve) passent sur une autre ligne.
  const timeline = $derived.by(() => {
    // Les années de l'infobox sont des années de calendrier : « 2018–2024 » = de l'été 2018 à l'été 2024, soit 6 ans ; un passage d'une seule année vaut 1 an.
    const spells = (d?.career ?? []).filter((r: any) => r.start_year != null).map((r: any) => ({ ...r, dur: Math.max(1, (r.end_year ?? new Date().getFullYear()) - r.start_year) }));
    if (spells.length < 2) return null;
    // Même club (équipe réserve comprise : « Marseille B » puis ou pendant « Marseille ») : des passages qui se suivent ou se chevauchent ne font qu'une barre.
    const merged: any[] = [];
    for (const r of [...spells].sort((a: any, b: any) => a.start_year - b.start_year || a.dur - b.dur)) {
      const k = r.club_qid ?? r.club_link;
      const prev = k && merged.find((m) => m.k === k && m.loan === r.loan && r.start_year <= m.start_year + m.dur);
      const part = `${r.club_name} ${r.years_raw}`;
      if (!prev) { merged.push({ ...r, k, parts: [part] }); continue; }
      prev.dur = Math.max(prev.start_year + prev.dur, r.start_year + r.dur) - prev.start_year;
      prev.parts.push(part);
      if (r.club_name.length < prev.club_name.length) prev.club_name = r.club_name;           // le nom de l'équipe première, sans « B »
    }
    const min = Math.min(...spells.map((r: any) => r.start_year)), max = Math.max(...spells.map((r: any) => r.start_year + r.dur));
    const span = Math.max(1, max - min);
    const lanes: number[] = [];                                   // fin du dernier passage de chaque ligne
    const bars = merged.map((r: any) => {
      let lane = lanes.findIndex((e) => e <= r.start_year);
      if (lane < 0) { lane = lanes.length; lanes.push(0); }
      lanes[lane] = r.start_year + r.dur;
      return { ...r, lane, left: (100 * (r.start_year - min)) / span, width: Math.max(3, (100 * r.dur) / span) };
    });
    const step = span > 14 ? 5 : span > 8 ? 2 : 1;
    const ticks = Array.from({ length: Math.ceil(span / step) + 1 }, (_, i) => min + i * step).filter((y) => y <= max).map((y) => ({ y, left: (100 * (y - min)) / span }));
    return { bars, lanes: lanes.length, ticks };
  });
  // Carte du parcours : un écusson par club, numéroté dans l'ordre des passages (un retour au club ajoute son numéro), relié par le trajet.
  const trip = $derived.by(() => {
    const rows: any[] = d?.career ?? [];
    const stops = new Map<string, MapStop & { steps: number[] }>();
    const line: [number, number][] = [];
    let step = 0, last = "", off = 0;
    const senior = seniorTeam(rows, "club_lat", "club_lon");
    for (const row of rows) {
      const r = senior(row);                  // « Lille II » puis « Lille » : un seul écusson, une seule étape
      if (r.club_lat == null || r.club_lon == null) { off++; continue; }
      const id = String(r.club_qid ?? r.club_link);
      if (id === last) continue;
      last = id; step++;
      let s = stops.get(id);
      if (!s) stops.set(id, (s = { id, lat: r.club_lat, lon: r.club_lon, name: r.club_name, logo: r.club_logo, color: r.club_colors, size: 32, steps: [] }));
      s.steps.push(step);
      line.push([r.club_lon, r.club_lat]);
    }
    if (stops.size < 2) return null;
    return { stops: [...stops.values()].map((s) => ({ ...s, badge: s.steps.join(", ") })), line, off };
  });
  // Vue du parcours : tableau (par défaut), frise ou carte, au choix du visiteur, mémorisée dans son navigateur.
  const VIEW_KEY = "openfootballbase.careerView";
  type CareerView = "table" | "timeline" | "map";
  let careerView: CareerView = $state((() => { try { const v = localStorage.getItem(VIEW_KEY); return v === "timeline" || v === "map" ? v : "table"; } catch { return "table"; } })());
  const setCareerView = (v: CareerView) => { careerView = v; try { localStorage.setItem(VIEW_KEY, v); } catch { /* stockage indisponible */ } };
  const sum = (rows: any[], k: "apps" | "goals") => rows.reduce((n, r) => n + (r[k] ?? 0), 0);
  // Résumé de carrière : clubs (toutes les lignes de l'infobox, prêts compris) + sélection A. Pas de passes : Wikipedia ne les publie pas.
  const totals = $derived.by(() => {
    if (!d || (!d.career.length && !senior && !d.statClub.length)) return null;
    // Le tableau « Career statistics » (toutes compétitions) prime sur l'infobox (championnat seulement) quand il existe.
    const useStats = d.statClub.length > 0;
    const clubApps = sum(useStats ? d.statClub : d.career, "apps"), clubGoals = sum(useStats ? d.statClub : d.career, "goals");
    const natApps = senior?.caps ?? 0, natGoals = senior?.goals ?? 0;
    return { apps: clubApps + natApps, goals: clubGoals + natGoals, clubApps, clubGoals, natApps, natGoals, hasNat: !!senior };
  });

  // Quatre vues : Profil (faits, saison, derniers matchs), Parcours (clubs puis sélections), Statistiques et Palmarès. L'onglet est dans l'adresse (`?tab=`) : partageable, et le retour du navigateur le restitue.
  // Une vue sans donnée n'a pas d'onglet ; le palmarès se charge à part (PlayerHonours) et signale par `honoursHas` s'il a quelque chose à montrer.
  type Tab = "profile" | "coach" | "path" | "stats" | "value" | "honours" | "card";
  const TAB_LABEL: Record<Tab, string> = { profile: "plProfile", coach: "coachRole", path: "tlTitle", stats: "plStats", value: "valTab", honours: "honours", card: "cardTitle" };
  const job = $derived(d?.coach ? currentJob(d.coach) : null);
  const retired = $derived(!!d && d.p.last !== d.p.latest);
  let honoursHas = $state(false);
  $effect(() => { key; honoursHas = false; });
  const tabs = $derived<Tab[]>(["profile", ...(d?.coach ? (["coach"] as Tab[]) : []), "path", ...(d?.statClub.length ? (["stats"] as Tab[]) : []), ...(d?.value?.length ? (["value"] as Tab[]) : []), ...(honoursHas ? (["honours"] as Tab[]) : [])]);
  const tab = $derived.by<Tab>(() => {
    const want = route.query.get("tab") as Tab | null;
    if (want === "card") return "card";                                                                  // onglet caché (œuf de Pâques) : pas dans la liste, atteint par trois clics sur le nom
    return want && tabs.includes(want) ? want : d?.coach && job && retired ? "coach" : "profile";      // entraîneur en poste : on arrive sur ce qu'il fait aujourd'hui
  });
  const setTab = (v: Tab) => {
    const qs = new URLSearchParams(route.query);
    qs.set("tab", v);
    location.hash = `#/${route.lang}/${route.parts.map(encodeURIComponent).join("/")}?${qs}`;
  };
</script>

<div class="max-sm:hidden"><Crumbs /></div>
{#if res.loading && !d}
  <Spinner />
{:else if res.error}
  <ErrorBox message={res.error} />
{:else if !d}
  <NotFound message={t("noResult")} />
{:else}
  <!-- Le bandeau ne dit que qui c'est (couleur du club en liseré, photo, nom, club), pour que les onglets viennent juste dessous. -->
  <header class="card relative overflow-hidden">
    <!-- Téléphone : le signet seul dans le coin ; les liens externes sont en bas de l'onglet Profil, pour un en-tête court. -->
    <div class="absolute right-1 top-2 flex sm:hidden"><ShareButton bare title={d.p.name} url={shareUrl} /><FollowButton bare item={followItem} /></div>
    {#if kit[0]}<div class="flex h-1.5 border-b border-line" aria-hidden="true"><span class="flex-1" style:background={kit[0]}></span>{#if kit[1]}<span class="w-1/3" style:background={kit[1]}></span>{/if}</div>{/if}
    <div class="flex flex-wrap items-center gap-x-5 gap-y-3 p-4 sm:p-6" style:background={kit[0] ? `color-mix(in oklab, ${kit[0]} 9%, var(--surface))` : "var(--surface)"}>
      {#if d.profile?.photo_url && !photoFailed}
        <!-- Cadre carré calé sur le haut : le visage est presque toujours en haut de l'image. -->
        {#key d.profile.photo_url}
        <img class="size-20 shrink-0 rounded-2xl border border-line bg-surface-2 object-cover sm:size-28" style:object-position="50% 12%" src={d.profile.photo_url} alt={d.profile.photo_caption || d.p.name} loading="lazy" width="112" height="112"
          onerror={() => (photoFailed = true)} />
        {/key}
      {/if}
      <div class="min-w-0 flex-1">
        <h1 class="select-none [-webkit-touch-callout:none] max-sm:pr-20 text-2xl font-extrabold leading-tight tracking-tight sm:text-4xl" onclick={tripleCard}>{d.p.name}</h1>
        {#if d.profile?.full_name && fold(d.profile.full_name) !== fold(d.p.name)}<p class="mt-0.5 text-sm text-muted max-sm:truncate max-sm:pr-20">{d.profile.full_name}</p>{/if}
        {#if job && retired}
          <p class="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm sm:text-base">
            <span class="text-muted">{t("coachRole")}</span>
            {#if job.link && app.clubs.has(job.link)}
              <a class="inline-flex min-h-8 items-center gap-2 font-semibold no-underline hover:underline" href={href("club", enc(job.link))}><Logo club={clubOf(job.link)} size={22} />{clubName(clubOf(job.link))}</a>
            {:else}<span class="inline-flex min-h-8 items-center gap-2 font-semibold">{#if nationalTeam(job.team).flag}<Flag code={nationalTeam(job.team).flag} size={18} />{/if}{nationalTeam(job.team).name}</span>{/if}
          </p>
        {:else if home}
          <p class="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm sm:text-base">
            {#if home.note}<span class="text-muted">{home.note}</span>{/if}
            {#if home.to}<a class="inline-flex min-h-8 items-center gap-2 font-semibold no-underline hover:underline" href={home.to}><Logo club={home.club} size={22} />{home.name}</a>
            {:else}<span class="inline-flex min-h-8 items-center gap-2 font-semibold"><Logo club={home.club} size={22} />{home.name}</span>{/if}
            {#if home.when}<span class="tabular-nums text-muted">{t("inYear")} {home.when}</span>{/if}
          </p>
        {/if}
        {#if natLabel || bornShort}
          <p class="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm sm:text-base">
            {#if natLabel}<span class="inline-flex items-center gap-2">{#if d.p.flag}<Flag code={d.p.flag} size={18} />{/if}{natLabel}</span>{/if}
            {#if bornShort}<span class="tabular-nums">{bornShort}</span>{/if}
          </p>
        {/if}
      </div>
      <div class="flex flex-col items-end gap-1 self-start max-sm:hidden">
        <div class="flex items-center gap-2"><ShareButton title={d.p.name} url={shareUrl} /><FollowButton item={followItem} /><WikiButton urls={d.urls} kind="wikiPlayer" /></div>
        {#if d.external.length}
          <p class="flex flex-wrap items-center gap-x-4 text-sm"><span class="sr-only">{t("externalIds")}</span>
            {#each d.external as [label, url] (label)}<a class="link inline-flex min-h-10 items-center gap-1" href={url} target="_blank" rel="noopener">{label}<span aria-hidden="true">↗</span></a>{/each}</p>
        {/if}
      </div>
    </div>
  </header>

  <!-- Collante sous la barre du haut (mobile) : on change de vue sans remonter. Fond plein, pas de flou. -->
  <div class="sticky top-[calc(var(--head)+env(safe-area-inset-top))] z-20 -mx-4 mt-3 bg-bg px-4 py-2 sm:mx-0 sm:px-0 lg:top-0">
    <Segmented label={t("plViews")} idPrefix="ptab" value={tab} onselect={setTab} items={tabs.map((v) => ({ key: v, label: t(TAB_LABEL[v]) }))} />
  </div>

  {#if tab === "profile"}
    <div role="tabpanel" id="ppanel-profile" aria-labelledby="ptab-profile">
      {#if facts.length}
        <!-- Les faits en valeur d'abord, libellé dessous. -->
        <dl class="card mt-1 grid grid-cols-2 gap-x-6 gap-y-5 px-4 py-5 sm:mt-3 sm:grid-cols-[repeat(auto-fit,minmax(9rem,1fr))] sm:px-6">
          {#each facts as f (f.k)}
            <div class="flex min-w-0 flex-col-reverse justify-end gap-0.5 {f.k === 'bp' ? 'col-span-2' : ''}">
              <dt class="text-sm text-muted">{f.label}</dt>
              <dd class="flex items-center gap-2 text-lg font-semibold leading-tight {f.accent ? 'text-accent' : ''}">{#if f.flag}<Flag code={f.flag} label={f.value} />{/if}<span class="min-w-0 text-balance">{f.value}</span></dd>
              {#if f.sub}<dd class="text-xs tabular-nums text-muted order-first">{f.sub}</dd>{/if}
            </div>
          {/each}
        </dl>
      {/if}
      <!-- Grand écran : la saison et les derniers matchs côte à côte. -->
      <div class="lg:grid lg:grid-cols-2 lg:items-start lg:gap-x-6"><PlayerNow qid={d.p.qid ?? null} statClub={statRows} latest={String(d.p.latest)} /></div>
      {#if links.length}
        <ul class="mt-4 flex gap-2 sm:hidden" aria-label={t("externalIds")}>
          {#each links as [label, url] (label)}
            <li class="min-w-0 flex-1"><a class="flex min-h-11 items-center justify-center gap-1 rounded-xl border border-line bg-surface px-1 text-sm font-semibold text-muted no-underline active:bg-surface-2" href={url} target="_blank" rel="noopener">{label}<span aria-hidden="true">↗</span></a></li>
          {/each}
        </ul>
      {/if}
    </div>
  {/if}

  {#if tab === "card"}
    <div role="tabpanel" id="ppanel-card" aria-label={t("cardTitle")}>
      <PlayerCard pkey={key} name={d.p.name} flag={d.p.flag} photo={photoFailed ? null : d.profile?.photo_url ?? null} club={cardClub} onclose={() => setTab("profile")} />
    </div>
  {/if}

  {#if tab === "coach" && d.coach}
    <div role="tabpanel" id="ppanel-coach" aria-labelledby="ptab-coach" class="mt-4 max-w-2xl sm:mt-6">
      <h2 class="mb-2 text-lg font-bold">{t("coachCareer")}</h2>
      <CoachCareer infobox={d.coach.infobox} tenures={d.coach.tenures} />
    </div>
  {/if}

  {#if tab === "path"}
  <div role="tabpanel" id="ppanel-path" aria-labelledby="ptab-path">
  {#if d.career.length || d.national.length}
    {@const asTimeline = timeline && careerView === "timeline" && d.career.length > 0}
    {@const asMap = trip && careerView === "map"}
    <section class="card mt-1 overflow-hidden sm:mt-3">
      <div class="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
        <h2 class="text-lg font-bold">{t("carTitle")}</h2>
        {#if timeline || trip}
          <ViewToggle label={t("viewMode")} value={careerView} onselect={setCareerView}
            items={[{ key: "table" as CareerView, label: t("tlTable"), icon: "list" }, ...(timeline ? [{ key: "timeline" as const, label: t("tlTimeline"), icon: "timeline" as const }] : []), ...(trip ? [{ key: "map" as const, label: t("viewMap"), icon: "map" as const }] : [])]} />
        {/if}
      </div>
      <div class="border-t border-line/60">
      {#if asMap && trip}
        <ClubsMap flush stops={trip.stops} line={trip.line} label="{t('viewMap')}, {d.p.name}" />
        {#if trip.off}<p class="border-t border-line/60 px-5 py-2 text-xs text-muted">{trip.off} {t("pathOffMap")}</p>{/if}
      {:else if asTimeline}
        <div class="px-5 pb-3 pt-4">
        <div class="relative" style:height="{timeline.lanes * 2.75 + 1.5}rem" role="list">
        {#each timeline.ticks as tk}<span class="absolute top-0 h-full border-l border-dashed border-line" style:left="{tk.left}%" aria-hidden="true"></span>{/each}
        {#each timeline.bars as b (b.seq)}
          <div role="listitem" class="absolute flex h-10 items-center gap-1.5 overflow-hidden rounded-lg border px-1.5 text-sm font-medium {b.loan ? 'border-dashed border-info bg-info-soft' : 'border-accent/50 bg-accent-soft'}"
            style:left="{b.left}%" style:width="{b.width}%" style:top="{b.lane * 2.75}rem" title="{b.parts.join(', ')}{b.loan ? ' (' + t('tlLoan') + ')' : ''}">
            <Logo club={{ logo_url: b.club_logo, colors_hex: b.club_colors, club_name: b.club_name }} size={22} />
            <span class="truncate">{b.club_name}</span>
          </div>
        {/each}
      </div>
      <div class="relative mt-1 h-5 text-xs text-muted tabular-nums" aria-hidden="true">
        {#each timeline.ticks as tk}<span class="absolute -translate-x-1/2" style:left="{tk.left}%">{tk.y}</span>{/each}
      </div>
        </div>
      {/if}
      <CareerList career={asTimeline ? [] : d.career} national={d.national} />
      </div>
      {#if d.career.length}
      <p class="border-t border-line/60 px-5 py-3 text-xs text-muted">{t("careerFullNote")}
        <a class="link" href={wikiUrl("en", d.career[0].source_title)} hreflang="en" target="_blank" rel="noopener">{t("careerSrc")}</a></p>
      {/if}
    </section>
  {:else}
    <p class="mt-6 text-muted">{t("noCareer")}</p>
  {/if}
  {#if d.transfers.length}<PlayerTransfers rows={d.transfers} />{/if}
  </div>
  {/if}

  {#if tab === "stats" && d.statClub.length}
    <div role="tabpanel" id="ppanel-stats" aria-labelledby="ptab-stats">
      <PlayerStats club={statRows} national={d.statNat} sources={d.statSources} />
    </div>
  {/if}

  {#if tab === "value" && d.value?.length}
    <div role="tabpanel" id="ppanel-value" aria-labelledby="ptab-value">
      <PlayerValue rows={d.value} stats={d.statClub} />
    </div>
  {/if}

  <!-- Toujours monté (une fois la fiche chargée) pour que l'onglet Palmarès sache s'il a du contenu ; `d` reste celui du joueur précédent tant que le chargement dure -->
  {#if !res.loading}
    <div role="tabpanel" id="ppanel-honours" aria-labelledby="ptab-honours" class={tab === "honours" ? "" : "hidden"}>
      <PlayerHonours pkey={key} qid={d.p.qid ?? null} bind:has={honoursHas} />
    </div>
  {/if}

  {#if d.profile?.photo_url && !photoFailed}
    <!-- Crédit de la photo (exigé par sa licence) : en bas de page, avec les sources, hors de l'en-tête. -->
    <p class="mt-6 text-[0.7rem] leading-snug text-muted">
      <a class="link" href={d.profile.photo_page} target="_blank" rel="noopener">{t("photoBy")} : {d.profile.photo_author || "Wikipedia / Commons"}{d.profile.photo_license ? `, ${d.profile.photo_license}` : ""}</a>
    </p>
  {/if}
{/if}
