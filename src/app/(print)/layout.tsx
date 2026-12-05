export default function PrintLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-dvh bg-neutral-200 py-6 text-black print:bg-white print:py-0">
      {children}
    </div>
  );
}
