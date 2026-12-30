// Signs a player in with a full username (ahmad#4478) and a password.
// It checks the password itself, never tells anyone the email, and gives the same answer
// for a player who doesn't exist as for a wrong password.
import { createClient } from "npm:@supabase/supabase-js@2";

const HEAD = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
  "Cache-Control": "no-store",
};
const say = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: HEAD });

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: HEAD });
  if (req.method !== "POST") return say(405, { error: "method" });
  let who = "", password = "";
  try {
    const b = await req.json();
    who = String(b.username ?? "").trim().toLowerCase();
    password = String(b.password ?? "");
  } catch { return say(400, { error: "bad_request" }); }
  const m = /^([a-z]{3,16})#([0-9]{4})$/.exec(who);
  if (!m || !password || password.length > 200) return say(400, { error: "wrong_login" });

  const url = Deno.env.get("SUPABASE_URL")!, quiet = { auth: { persistSession: false, autoRefreshToken: false } };
  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, quiet);
  const { data: email, error } = await admin.rpc("login_email", { name: m[1], digits: m[2] });
  if (error) return error.message.includes("too_many_tries") ? say(429, { error: "too_many_tries" }) : say(500, { error: "server" });

  const open = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, quiet);
  const { data, error: no } = await open.auth.signInWithPassword({ email: email ?? "nobody@nation965.invalid", password });
  if (no?.code === "email_not_confirmed") return say(403, { error: "email_not_confirmed" });
  if (no?.status === 429) return say(429, { error: "too_many_tries" });
  if (no || !data.session) return say(400, { error: "wrong_login" });
  return say(200, { access_token: data.session.access_token, refresh_token: data.session.refresh_token });
});
