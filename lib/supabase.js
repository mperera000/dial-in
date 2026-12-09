// Server-only Supabase access with the secret key. Never import this from the page.
// Without SUPABASE_URL / SUPABASE_SECRET_KEY, writes are skipped (local dev and tests).

import { createClient } from "@supabase/supabase-js";

let client;
let override;

function getClient() {
  if (override !== undefined) return override;
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) return null;
  client ??= createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  return client;
}

// Tests pass a fake client ({ from(table) { return { insert, upsert } } }) or null.
export function setSupabaseForTests(fake) {
  override = fake;
}

export async function insertRow(table, row) {
  const supabase = getClient();
  if (!supabase) return { skipped: true };
  const { error } = await supabase.from(table).insert(row);
  if (error) console.warn(`[supabase] insert into ${table} failed: ${error.message}`);
  return { error };
}

export async function upsertRow(table, row, onConflict) {
  const supabase = getClient();
  if (!supabase) return { skipped: true };
  const { error } = await supabase.from(table).upsert(row, { onConflict });
  if (error) console.warn(`[supabase] upsert into ${table} failed: ${error.message}`);
  return { error };
}
