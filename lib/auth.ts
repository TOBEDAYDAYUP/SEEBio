import { createClient } from "@supabase/supabase-js";
const endpoint = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
export const authClient = endpoint && key ? createClient(endpoint, key) : null;
