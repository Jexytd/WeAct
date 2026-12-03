import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const appEnvironment = process.env.NEXT_PUBLIC_APP_ENV;

if (!url || !serviceKey || !appEnvironment) {
  throw new Error(
    "Jalankan dengan --env-file yang berisi NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, dan NEXT_PUBLIC_APP_ENV.",
  );
}

const projectRef = new URL(url).hostname.split(".")[0];
const supabase = createClient(url, serviceKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const tables = [
  "units",
  "positions",
  "profiles",
  "tasks",
  "task_collaborators",
  "task_status_history",
];

const counts = {};

for (const table of tables) {
  const { count, error } = await supabase
    .from(table)
    .select("*", { count: "exact", head: true });

  counts[table] = error ? `gagal: ${error.message}` : (count ?? 0);
}

const { data: authData, error: authError } = await supabase.auth.admin.listUsers({
  page: 1,
  perPage: 1,
});

console.log(`Lingkungan : ${appEnvironment}`);
console.log(`Proyek     : ${projectRef}`);
console.log(
  `Auth users : ${authError ? `gagal: ${authError.message}` : (authData.total ?? authData.users.length)}`,
);

for (const [table, count] of Object.entries(counts)) {
  console.log(`${table.padEnd(21)}: ${count}`);
}
