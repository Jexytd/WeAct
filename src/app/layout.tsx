import type { Metadata, Viewport } from "next";
import { Public_Sans, Source_Serif_4 } from "next/font/google";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import "./globals.css";

const publicSans = Public_Sans({
  variable: "--font-public-sans",
  subsets: ["latin"],
  display: "swap",
});

const sourceSerif = Source_Serif_4({
  variable: "--font-source-serif",
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "WeAct",
    template: "%s · WeAct",
  },
  description:
    "Ruang kerja kantor untuk mengatur organisasi, tugas, dan kalender dalam satu tempat.",
};

export const viewport: Viewport = {
  themeColor: "#1F4A38",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="id"
      className={`${publicSans.variable} ${sourceSerif.variable} h-full`}
    >
      <body className="min-h-full bg-background text-foreground antialiased">
        <TooltipProvider>
          {children}
          <Toaster theme="light" position="top-right" richColors closeButton />
        </TooltipProvider>
      </body>
    </html>
  );
}
