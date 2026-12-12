-- Pets that already have a room keep it, even at level one.
ALTER TABLE user_pets ADD COLUMN encounter_stage VARCHAR(12) NOT NULL DEFAULT 'complete'
    CHECK (encounter_stage IN ('window', 'path', 'egg', 'home', 'incubator', 'hatch', 'complete'));
ALTER TABLE user_pets ALTER COLUMN encounter_stage SET DEFAULT 'window';

ALTER TABLE user_pets DROP CONSTRAINT user_pets_home_id_check;
ALTER TABLE user_pets ADD CHECK (home_id BETWEEN 0 AND 11);
ALTER TABLE pet_owned_homes DROP CONSTRAINT pet_owned_homes_home_id_check;
ALTER TABLE pet_owned_homes ADD CHECK (home_id BETWEEN 1 AND 11);
