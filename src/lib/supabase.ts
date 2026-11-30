import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const isSupabaseConfigured = Boolean(
  supabaseUrl &&
  supabaseAnonKey &&
  !supabaseUrl.includes('your-project-ref')
);

export const supabase = createClient(
  supabaseUrl || 'https://placeholder.supabase.co',
  supabaseAnonKey || 'placeholder-anon-key',
  {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  }
);

export async function invokeEdgeFunction<TInput, TOutput>(
  functionName: string,
  payload: TInput,
  maxRetries = 2
): Promise<TOutput> {
  if (!isSupabaseConfigured) {
    throw new Error('Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to .env.');
  }

  let lastError: Error | null = null;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const { data, error } = await supabase.functions.invoke<TOutput>(functionName, {
        body: payload as Record<string, unknown>,
      });
      if (error) {
        let detailedMessage = error.message || `Edge function ${functionName} failed`;
        const ctx = (error as { context?: Response }).context;
        if (ctx && typeof ctx.json === 'function') {
          try {
            const body = (await ctx.json()) as { error?: string; message?: string };
            if (body?.error || body?.message) {
              detailedMessage = body.error || body.message || detailedMessage;
            }
          } catch {
            // ignore non-JSON body
          }
        }
        throw new Error(detailedMessage);
      }
      if (!data) {
        throw new Error(`Empty response from ${functionName}`);
      }
      return data;
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err));
      if (attempt < maxRetries) {
        const delayMs = 600 * Math.pow(2, attempt);
        await new Promise((res) => setTimeout(res, delayMs));
      }
    }
  }
  throw lastError ?? new Error(`Edge function ${functionName} failed`);
}
