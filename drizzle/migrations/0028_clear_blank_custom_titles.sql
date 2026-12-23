-- Saving feed settings with an empty name stored '', which hid the feed's own title.
UPDATE "subscriptions" SET "custom_title" = NULL WHERE btrim("custom_title") = '';
