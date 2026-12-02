-- uhub 0074 (full review, December 2026): visitors read the platform settings they need (join form state, support contact,
-- maintenance notice), not who last changed them (updated_by, an internal account id). Signed-in users keep their reading.
-- ORDER: apply only AFTER the app that reads named columns (data/platform.js settings(), released with 0068-0073) is published:
-- the previous app reads select=* as a visitor, which this would refuse (add first, remove later).
revoke select on platform_settings from anon;
grant select (id, join_requests_open, support_email, support_phone, maintenance_message, expiry_grace_days, updated_at)
  on platform_settings to anon;
