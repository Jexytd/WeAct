import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const appEnvironment = process.env.NEXT_PUBLIC_APP_ENV;

if (!url || !serviceKey) {
  throw new Error(
    "Jalankan dengan --env-file yang berisi NEXT_PUBLIC_SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY.",
  );
}

// Urutan mengikuti foreign key agar mudah dipulihkan kembali.
const tables = [
  "units",
  "positions",
  "profiles",
  "projects",
  "project_members",
  "milestones",
  "tasks",
  "task_collaborators",
  "task_status_history",
  "task_activity",
  "task_comments",
  "task_comment_attachments",
  "task_comment_mentions",
  "doc_folders",
  "documents",
  "document_versions",
  "task_documents",
  "letter_agenda_sequences",
  "letter_registrars",
  "disposition_instructions",
  "incoming_letters",
  "incoming_letter_contents",
  "incoming_letter_files",
  "dispositions",
  "disposition_instruction_links",
  "disposition_recipients",
  "disposition_events",
  "notifications",
  "notification_preferences",
  "approval_flows",
  "approval_flow_steps",
  "approval_requests",
  "approval_request_steps",
  "approval_actions",
  "approval_attachments",
];

const pageSize = 1000;
const supabase = createClient(url, serviceKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

async function fetchTable(table) {
  const rows = [];

  for (let from = 0; ; from += pageSize) {
    const { data, error } = await supabase
      .from(table)
      .select("*")
      .range(from, from + pageSize - 1);

    if (error) {
      throw new Error(`Gagal membaca ${table}: ${error.message}`);
    }

    rows.push(...data);

    if (data.length < pageSize) {
      return rows;
    }
  }
}

const tablesData = {};

for (const table of tables) {
  tablesData[table] = await fetchTable(table);
  console.log(`${table.padEnd(24)}: ${tablesData[table].length}`);
}

const now = new Date();
const stamp = now.toISOString().replace(/[:.]/g, "-");
const directory = path.resolve("backups");
const file = path.join(
  directory,
  `weact-${appEnvironment ?? "unknown"}-${stamp}.json`,
);

await mkdir(directory, { recursive: true });
await writeFile(
  file,
  JSON.stringify(
    {
      exported_at: now.toISOString(),
      environment: appEnvironment ?? null,
      project_ref: new URL(url).hostname.split(".")[0],
      tables: tablesData,
    },
    null,
    2,
  ),
  "utf8",
);

const rowCount = Object.values(tablesData).reduce(
  (total, rows) => total + rows.length,
  0,
);

const { error: auditError } = await supabase.rpc("log_event", {
  p_action: "export",
  p_entity_type: "backup",
  p_actor_name: "Cadangan JSON",
  p_changed_fields: ["row_count", "environment", "file", "format"],
  p_new_values: {
    environment: appEnvironment ?? null,
    row_count: rowCount,
    file: path.basename(file),
    format: "json",
  },
});

if (auditError) {
  console.error(`Gagal mencatat ekspor cadangan: ${auditError.message}`);
}

console.log(`\nCadangan JSON ditulis ke ${file}`);
