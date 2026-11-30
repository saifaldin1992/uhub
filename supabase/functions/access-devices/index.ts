// uhub: the single interface between the university's card readers / door and elevator controllers and the system
// (docs/cards 05). Independent of the device maker: each maker's gateway or adapter speaks this interface.
// Every request carries the device's own secret token in the header `x-device-token` (only its hash is stored).
//   POST { action: "sync" }                                → the snapshot to decide offline: points, allowed chip hashes, windows
//   POST { action: "ack", version }                        → the device applied this version (the screens show it)
//   POST { action: "check", point_id, uid, floor? }        → decision now (devices that are always online); at an elevator
//                                                             reader, `floor` is the code of the floor chosen
//   POST { action: "events", events: [{ event_id, point_id, uid, at, direction, floor?, result?, reason? }] } → up to 500; resent
//                                                             events are stored once
// The elevator itself is driven only by its approved controller; this interface only answers who may choose which floor.
// Chips are identified by sha256("<institution code>:<UID in upper-case hex>"); raw UIDs sent here are hashed the same way.
import { createClient } from "jsr:@supabase/supabase-js@2";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "method not allowed" }, 405);
  const token = req.headers.get("x-device-token") ?? "";
  if (!/^[0-9a-f]{48}$/.test(token)) return json({ error: "unknown device" }, 401);
  let b: { action?: string; version?: number; point_id?: string; uid?: string; floor?: string; events?: unknown[] };
  try { b = await req.json(); } catch { return json({ error: "invalid JSON" }, 400); }

  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const call = async (fn: string, args: Record<string, unknown>) => {
    const { data, error } = await db.rpc(fn, args);
    if (error) {
      const unknown = /unknown device/.test(error.message);
      if (!unknown) console.error(fn, "failed:", error.message);
      return json({ error: unknown ? "unknown device" : error.message }, unknown ? 401 : 400);
    }
    return json(data ?? { ok: true });
  };
  switch (b.action) {
    case "sync": return call("device_snapshot", { p_token: token });
    case "ack": return call("device_ack", { p_token: token, p_version: Number(b.version) || 0 });
    case "check": return call("device_check", { p_token: token, p_point: b.point_id ?? null, p_uid: String(b.uid ?? ""),
      p_floor: b.floor ?? null });
    case "events": return call("device_events", { p_token: token, p_events: Array.isArray(b.events) ? b.events : [] });
    default: return json({ error: "unknown action" }, 400);
  }
});
