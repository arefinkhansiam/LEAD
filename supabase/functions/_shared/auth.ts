import { createClient, type SupabaseClient, type User } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

export interface AuthContext {
  user: User;
  supabase: SupabaseClient;
  adminSupabase: SupabaseClient;
  businessProfile: Record<string, unknown> | null;
}

const RATE_LIMIT_PER_MINUTE = 30;

export async function authenticateAndLoad(req: Request, functionName: string): Promise<AuthContext> {
  const authHeader = req.headers.get('Authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    throw new HttpError('Missing or invalid Authorization header', 401);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';

  if (!supabaseUrl || !supabaseAnonKey || !serviceRoleKey) {
    throw new HttpError('Server configuration error', 500);
  }

  const supabase = createClient(supabaseUrl, supabaseAnonKey, {
    global: { headers: { Authorization: authHeader } },
  });

  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) {
    throw new HttpError('Unauthorized', 401);
  }

  const adminSupabase = createClient(supabaseUrl, serviceRoleKey);

  // Enforce per-user rate limit (30 AI calls/minute)
  const oneMinuteAgo = new Date(Date.now() - 60_000).toISOString();
  const { count, error: countError } = await adminSupabase
    .from('ai_usage_log')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', user.id)
    .gte('created_at', oneMinuteAgo);

  if (!countError && (count ?? 0) >= RATE_LIMIT_PER_MINUTE) {
    throw new HttpError(
      `Rate limit exceeded for ${functionName}. Maximum ${RATE_LIMIT_PER_MINUTE} AI calls per minute.`,
      429
    );
  }

  const { data: businessProfile } = await supabase
    .from('business_profiles')
    .select('*')
    .eq('user_id', user.id)
    .maybeSingle();

  return { user, supabase, adminSupabase, businessProfile };
}

export async function logAiUsage(
  adminSupabase: SupabaseClient,
  params: {
    userId: string;
    functionName: string;
    model: string;
    tokensIn: number;
    tokensOut: number;
    latencyMs: number;
    error?: string;
  }
) {
  await adminSupabase.from('ai_usage_log').insert({
    user_id: params.userId,
    function_name: params.functionName,
    model: params.model,
    tokens_in: params.tokensIn,
    tokens_out: params.tokensOut,
    latency_ms: params.latencyMs,
    error: params.error ?? null,
  });
}

export class HttpError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}
