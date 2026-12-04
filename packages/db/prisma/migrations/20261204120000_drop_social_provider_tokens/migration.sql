-- Sign-in keeps neither the Google or GitHub tokens nor the profile picture
-- (nothing read them); this clears what earlier sign-ins stored. Data only,
-- and safe to run again.
UPDATE "public"."accounts"
SET "accessToken" = NULL, "refreshToken" = NULL, "idToken" = NULL
WHERE "accessToken" IS NOT NULL
   OR "refreshToken" IS NOT NULL
   OR "idToken" IS NOT NULL;

UPDATE "public"."users"
SET "image" = NULL
WHERE "image" IS NOT NULL;
