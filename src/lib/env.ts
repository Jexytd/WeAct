export type AppEnvironment = "development" | "production";

const rawAppEnvironment = process.env.NEXT_PUBLIC_APP_ENV;

if (rawAppEnvironment !== "development" && rawAppEnvironment !== "production") {
  throw new Error(
    'NEXT_PUBLIC_APP_ENV harus diisi dengan "development" atau "production".',
  );
}

if (process.env.NODE_ENV === "development" && rawAppEnvironment === "production") {
  throw new Error(
    "Mode development tidak boleh memakai environment production. Isi .env.development.local dengan kredensial proyek Supabase development dan NEXT_PUBLIC_APP_ENV=development.",
  );
}

export const appEnvironment: AppEnvironment = rawAppEnvironment;
export const isDevelopmentEnvironment = appEnvironment === "development";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

if (!url || !publishableKey) {
  throw new Error(
    "NEXT_PUBLIC_SUPABASE_URL dan NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY wajib diisi.",
  );
}

export const supabaseUrl = url;
export const supabasePublishableKey = publishableKey;
