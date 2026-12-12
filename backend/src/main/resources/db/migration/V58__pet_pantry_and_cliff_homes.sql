ALTER TABLE user_pets DROP CONSTRAINT user_pets_home_id_check;
ALTER TABLE user_pets ADD CHECK (home_id BETWEEN 0 AND 10);
ALTER TABLE pet_owned_homes DROP CONSTRAINT pet_owned_homes_home_id_check;
ALTER TABLE pet_owned_homes ADD CHECK (home_id BETWEEN 1 AND 10);

ALTER TABLE user_pets ADD COLUMN pantry_revision INTEGER NOT NULL DEFAULT 0;
CREATE TABLE pet_pantry (
    user_id VARCHAR(36) NOT NULL REFERENCES user_pets(user_id) ON DELETE CASCADE,
    item VARCHAR(24) NOT NULL,
    quantity INTEGER NOT NULL CHECK (quantity >= 0),
    PRIMARY KEY (user_id, item)
);
