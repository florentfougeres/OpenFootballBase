// Distinctions individuelles masculines publiées sur le site (table `award`, une ligne par joueur classé, par édition). Périmètre : prix sportifs seulement.
// kind : « rank » = classement (le rang 1 est le lauréat, les suivants le podium ou les classés) ; « xi » = équipe type (11 joueurs par édition, pas de classement) ;
// « winner » = un seul lauréat par édition.
export type AwardKind = "rank" | "xi" | "winner";
export type AwardGroup = "best" | "scorer" | "young" | "position" | "team";
type Def = { fr: string; en: string; kind: AwardKind; group: AwardGroup };

export const AWARDS: Record<string, Def> = {
  BALLON_DOR: { fr: "Ballon d'Or", en: "Ballon d'Or", kind: "rank", group: "best" },
  FIFA_BEST: { fr: "FIFA The Best", en: "The Best FIFA Men's Player", kind: "rank", group: "best" },
  FIFA_WORLD_PLAYER: { fr: "Joueur mondial FIFA de l'année", en: "FIFA World Player of the Year", kind: "rank", group: "best" },
  UEFA_BEST_PLAYER: { fr: "Meilleur joueur UEFA", en: "UEFA Best Player in Europe", kind: "winner", group: "best" },
  UCL_PLAYER: { fr: "Joueur de la saison en Ligue des champions", en: "Champions League Player of the Season", kind: "winner", group: "best" },
  PFA_PLAYERS: { fr: "Joueur de l'année PFA", en: "PFA Players' Player of the Year", kind: "winner", group: "best" },
  FWA: { fr: "Joueur de l'année FWA", en: "FWA Footballer of the Year", kind: "winner", group: "best" },
  SOUTH_AMERICAN_EL_PAIS: { fr: "Joueur sud-américain de l'année (El País)", en: "South American Footballer of the Year (El País)", kind: "rank", group: "best" },
  SOUTH_AMERICAN_EL_MUNDO: { fr: "Joueur sud-américain de l'année (El Mundo)", en: "South American Footballer of the Year (El Mundo)", kind: "rank", group: "best" },
  AFRICAN_FOOTBALLER_CAF: { fr: "Joueur africain de l'année (CAF)", en: "African Footballer of the Year (CAF)", kind: "rank", group: "best" },
  AFRICAN_FOOTBALLER_FF: { fr: "Joueur africain de l'année (France Football)", en: "African Footballer of the Year (France Football)", kind: "rank", group: "best" },
  GOLDEN_SHOE: { fr: "Soulier d'or européen", en: "European Golden Shoe", kind: "winner", group: "scorer" },
  GERD_MULLER: { fr: "Trophée Gerd Müller", en: "Gerd Müller Trophy", kind: "winner", group: "scorer" },
  GOLDEN_BOY: { fr: "Golden Boy", en: "Golden Boy", kind: "winner", group: "young" },
  KOPA: { fr: "Trophée Kopa", en: "Kopa Trophy", kind: "rank", group: "young" },
  UCL_YOUNG_PLAYER: { fr: "Jeune joueur de la Ligue des champions", en: "Champions League Young Player of the Season", kind: "winner", group: "young" },
  YASHIN: { fr: "Trophée Yachine", en: "Yashin Trophy", kind: "rank", group: "position" },
  UCL_GOALKEEPER: { fr: "Meilleur gardien de la Ligue des champions", en: "Champions League Goalkeeper of the Season", kind: "winner", group: "position" },
  UCL_DEFENDER: { fr: "Meilleur défenseur de la Ligue des champions", en: "Champions League Defender of the Season", kind: "winner", group: "position" },
  UCL_MIDFIELDER: { fr: "Meilleur milieu de la Ligue des champions", en: "Champions League Midfielder of the Season", kind: "winner", group: "position" },
  UCL_FORWARD: { fr: "Meilleur attaquant de la Ligue des champions", en: "Champions League Forward of the Season", kind: "winner", group: "position" },
  FIFPRO_WORLD_XI: { fr: "Équipe type FIFPRO", en: "FIFPRO World XI", kind: "xi", group: "team" },
  UEFA_TEAM_OF_THE_YEAR: { fr: "Équipe de l'année UEFA", en: "UEFA Team of the Year", kind: "xi", group: "team" },
};
export const AWARD_GROUPS: AwardGroup[] = ["best", "scorer", "young", "position", "team"];
export const awardName = (code: string, lang: string) => (AWARDS[code] ? AWARDS[code][lang === "fr" ? "fr" : "en"] : code);
