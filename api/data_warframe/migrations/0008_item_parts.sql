-- Parts needed to build each item (ExportRecipes): its blueprint and its components,
-- without raw resources. Items that are not built from parts have no rows.
CREATE TABLE item_parts (
    item_unique_name text NOT NULL,     -- what the recipe builds
    part_unique_name text NOT NULL,     -- a component, or the recipe itself (the blueprint)
    is_blueprint     boolean NOT NULL,
    count            integer NOT NULL,
    position         integer NOT NULL,  -- blueprint first, then in recipe order
    PRIMARY KEY (item_unique_name, part_unique_name)
);

-- Component names per language (ExportResources). Weapons used as parts are in `items`.
CREATE TABLE part_names (
    unique_name text NOT NULL,
    locale      text NOT NULL,
    name        text NOT NULL,
    PRIMARY KEY (unique_name, locale)
);
