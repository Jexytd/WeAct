import type { Metadata } from "next";
import { getDriveContext } from "@/lib/drive.server";
import { DriveShell } from "@/components/weact/drive/drive-shell";

export const metadata: Metadata = {
  title: "WeAct Drive",
};

export default async function DriveLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const context = await getDriveContext();

  return (
    <DriveShell workspaces={context.workspaces}>{children}</DriveShell>
  );
}
