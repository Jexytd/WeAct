"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ShieldAlert, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/client";

type ChainResult = {
  checked_count: number;
  is_valid: boolean;
  first_broken_id: number | null;
};

export function AuditIntegrityPanel() {
  const router = useRouter();
  const [checking, setChecking] = useState(false);
  const [result, setResult] = useState<ChainResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function verify() {
    if (checking) return;

    setChecking(true);
    setError(null);

    const supabase = createClient();
    const { data, error: rpcError } = await supabase.rpc(
      "verify_audit_chain",
      {},
    );

    if (rpcError) {
      console.error("AuditIntegrityPanel: failed", rpcError.message);
      setError("Rantai audit belum dapat diverifikasi. Coba lagi.");
      setChecking(false);
      return;
    }

    const row = (data ?? [])[0] as ChainResult | undefined;

    if (!row) {
      setError("Rantai audit belum dapat diverifikasi. Coba lagi.");
      setChecking(false);
      return;
    }

    setResult(row);
    setChecking(false);
    router.refresh();
  }

  return (
    <section className="rounded-lg border border-border bg-card">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3">
        <div>
          <h2 className="font-heading text-base font-semibold">
            Integritas rantai audit
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Setiap pemeriksaan ikut dicatat sebagai cek integritas.
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          className="h-11 gap-1.5 md:h-9"
          disabled={checking}
          onClick={() => void verify()}
        >
          <ShieldCheck className="size-4" aria-hidden="true" />
          {checking ? "Memeriksa…" : "Verifikasi rantai"}
        </Button>
      </header>

      <div className="px-4 py-4">
        {error ? (
          <p className="text-sm text-destructive" role="alert">
            {error}
          </p>
        ) : result ? (
          <div
            className={
              result.is_valid
                ? "flex items-start gap-2 text-sm text-status-done-foreground"
                : "flex items-start gap-2 text-sm text-status-overdue-foreground"
            }
            role="status"
          >
            {result.is_valid ? (
              <ShieldCheck className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
            ) : (
              <ShieldAlert className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
            )}
            <span>
              <span className="block font-medium">
                {result.is_valid
                  ? "Rantai audit valid."
                  : "Rantai audit rusak."}
              </span>
              <span className="block text-xs text-muted-foreground">
                {result.checked_count.toLocaleString("id-ID")} catatan
                diperiksa
                {result.first_broken_id
                  ? ` · rusak pertama pada #${result.first_broken_id}`
                  : ""}
                .
              </span>
            </span>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">
            Belum ada pemeriksaan pada sesi ini. Jalankan verifikasi untuk
            memastikan setiap catatan tersambung dengan hash sebelumnya.
          </p>
        )}
      </div>
    </section>
  );
}
