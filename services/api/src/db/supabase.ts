import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { config } from '../config/index.js';

let client: SupabaseClient | null = null;

export function getSupabaseClient(): SupabaseClient {
  if (client) return client;

  const url = config.supabase.url || process.env.SUPABASE_URL;
  const serviceRoleKey = config.supabase.serviceRoleKey || process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !serviceRoleKey) {
    throw new Error(
      'Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in environment. Data storage is strictly Supabase-only.'
    );
  }

  client = createClient(url, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });

  return client;
}

export async function verifySupabaseConnection(): Promise<void> {
  const supabase = getSupabaseClient();
  const { error } = await supabase.from('businesses').select('id').limit(1);
  if (error) {
    throw new Error(`Supabase connection check failed: ${error.message}`);
  }
}
