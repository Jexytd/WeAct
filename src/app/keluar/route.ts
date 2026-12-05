import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (user) {
    const { error } = await supabase.rpc("log_event", {
      p_action: "logout",
      p_entity_type: "auth",
      p_changed_fields: ["session"],
      p_new_values: { email: user.email ?? null },
    });

    if (error) {
      console.error("keluar: failed to log logout", error.message);
    }
  }

  await supabase.auth.signOut();

  const url = request.nextUrl.clone();
  url.pathname = "/masuk";
  url.search = "";
  return NextResponse.redirect(url);
}
