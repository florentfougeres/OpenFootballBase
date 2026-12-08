"""Pages de partage : une petite page par joueur (`p/<QID>.html`) et par club (`c/<QID>.html`), écrites dans le site construit.

Le site route par « # », que les robots d'aperçu ne reçoivent pas : sans ces pages, tout lien partagé s'intitule « OpenFootballBase ».
Chacune porte le nom, l'image et une ligne (le club en cours d'un joueur, le championnat d'un club), puis ouvre la fiche. La langue n'est pas imposée : le site prend celle du lecteur.

Usage : python3 scripts/share-pages.py <données Parquet> <site construit>
"""

import json
import sys
from html import escape
from pathlib import Path
from urllib.parse import quote

import duckdb


def page(name: str, line: str | None, image: str | None, route: str) -> str:
    meta = [("og:site_name", "OpenFootballBase"), ("og:title", name), ("og:description", line), ("og:image", image)]
    tags = "".join(f'<meta property="{k}" content="{escape(v)}">' for k, v in meta if v)
    target = json.dumps(f"../#/{route}").replace("<", "\\u003c")
    return (f'<!doctype html><meta charset="utf-8"><title>{escape(name)}</title>{tags}<meta name="twitter:card" content="summary">'
            f"<script>location.replace({target})</script>\n")


def js_enc(s: str) -> str:
    """Comme `encodeURIComponent`, pour retrouver l'adresse que le site construit lui-même."""
    return quote(s, safe="!~*'()")


def main(data: Path, site: Path) -> None:
    con = duckdb.connect()
    for table in ("squad", "club", "competition", "player_profile"):
        con.read_parquet(str(data / table / "*.parquet")).create_view(table)

    # Un joueur a une fiche dès qu'il figure dans un effectif. Le club n'est écrit que pour la saison en cours (un prêt passe après le club d'accueil).
    players = con.execute("""
        WITH p AS (
            SELECT player_qid AS qid, any_value(player) AS name, max(season) AS last,
                   arg_max(club, season || CASE WHEN stint = 'loan_out' THEN '0' ELSE '1' END) AS club
            FROM squad WHERE regexp_full_match(player_qid, 'Q[0-9]+') GROUP BY 1
        ),
        c AS (SELECT wikipedia_title, any_value(name_en) AS name FROM club GROUP BY 1),
        f AS (SELECT player_qid, any_value(photo_url) AS photo FROM player_profile GROUP BY 1)
        SELECT p.qid, p.name, CASE WHEN p.last = (SELECT max(season) FROM squad) THEN COALESCE(c.name, p.club) END, f.photo
        FROM p LEFT JOIN c ON c.wikipedia_title = p.club LEFT JOIN f ON f.player_qid = p.qid""").fetchall()

    # Clubs : ceux qui ont un effectif ou un écusson (la même règle que le bouton Partager de la fiche club).
    # La ligne est le championnat de la saison en cours (la ville des fiches est parfois un centre d'entraînement ou un siège).
    clubs = con.execute("""
        WITH l AS (
            SELECT s.club, any_value(k.name_en) AS league FROM squad s JOIN competition k ON k.code = s.competition
            WHERE s.season = (SELECT max(season) FROM squad) GROUP BY 1 HAVING count(DISTINCT s.competition) = 1
        )
        SELECT wikidata_qid, COALESCE(any_value(name_en), any_value(wikipedia_title)), any_value(l.league), any_value(logo_url), any_value(wikipedia_title)
        FROM club LEFT JOIN l ON l.club = club.wikipedia_title
        WHERE regexp_full_match(wikidata_qid, 'Q[0-9]+') AND wikipedia_title IS NOT NULL AND (has_squads OR logo_url IS NOT NULL)
        GROUP BY 1""").fetchall()

    for folder, rows in (("p", players), ("c", clubs)):
        (site / folder).mkdir(parents=True, exist_ok=True)
        for qid, name, line, image, *title in rows:
            route = f"club/{js_enc(title[0])}" if title else f"player/{qid}"
            (site / folder / f"{qid}.html").write_text(page(name, line, image, route), encoding="utf-8")

    print(f"{len(players)} pages de joueurs, {len(clubs)} pages de clubs")


if __name__ == "__main__":
    main(Path(sys.argv[1]), Path(sys.argv[2]))
