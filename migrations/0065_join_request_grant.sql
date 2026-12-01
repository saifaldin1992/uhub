-- uhub 0065: 0064 revoked the visitors' rights on every table, and with them the column-level right of 0008 that lets a
-- visitor without an account submit a join request (institution_requests). This puts that right back, exactly as 0008 set it.
grant insert (institution_name, gov, type, contact_name, contact_email, contact_phone, message)
  on institution_requests to anon, authenticated;
