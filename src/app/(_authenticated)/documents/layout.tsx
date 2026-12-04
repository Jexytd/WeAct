import { Suspense } from "react";
import { isLeader } from "@/lib/roles";
import { getDocumentsContext } from "@/lib/documents.server";
import { DocumentsShell } from "@/components/weact/documents/documents-shell";

export default async function DocumentsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const context = await getDocumentsContext();

  return (
    <Suspense
      fallback={
        <div className="space-y-4">
          <div className="h-8 w-48 animate-pulse rounded bg-muted" />
          <div className="h-[52px] w-full animate-pulse rounded-lg bg-muted" />
        </div>
      }
    >
      <DocumentsShell
        nav={context.nav}
        folders={context.folders}
        canManage={isLeader(context.profile.role)}
      >
        {children}
      </DocumentsShell>
    </Suspense>
  );
}
