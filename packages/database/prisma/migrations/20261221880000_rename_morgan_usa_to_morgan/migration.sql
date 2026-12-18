-- Equoria-uufof (owner ruling 2026-12-16): the breed is named "Morgan", never "Morgan USA".
-- Data only. Horses reference the breed by id, so they keep their breed. The rename is name-scoped:
-- it touches only the row named 'Morgan USA'. A database that already holds a 'Morgan' row is not
-- merged or overwritten: the migration stops with an error so the clash is reported. A database with
-- no 'Morgan USA' row (a fresh one) is left unchanged, and running the migration again changes nothing.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM breeds WHERE name = 'Morgan USA')
     AND EXISTS (SELECT 1 FROM breeds WHERE name = 'Morgan') THEN
    RAISE EXCEPTION 'Cannot rename breed Morgan USA to Morgan: a breed named Morgan already exists';
  END IF;
END
$$;

UPDATE breeds SET name = 'Morgan' WHERE name = 'Morgan USA';
