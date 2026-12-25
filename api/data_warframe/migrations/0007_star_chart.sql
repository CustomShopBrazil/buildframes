-- Missões e Junções que dão XP de maestria (Module:Missions/data da wiki). O Steel Path
-- dá o mesmo XP de novo.
CREATE TABLE star_chart_nodes (
    id           text PRIMARY KEY,  -- SolNode27, EarthToVenusJunction
    name         text NOT NULL,
    planet       text NOT NULL,
    mission_type text NOT NULL,
    mastery_xp   integer NOT NULL,
    min_level    integer NOT NULL,
    max_level    integer NOT NULL
);
