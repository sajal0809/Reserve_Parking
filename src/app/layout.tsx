import type { Metadata, Viewport } from "next";
import "./globals.css";
import { APP_NAME } from "@/lib/brand";

export const metadata: Metadata = {
  title: { default: `${APP_NAME} · Book a parking bay before you arrive`, template: `%s · ${APP_NAME}` },
  description: "Reserve a parking bay at the mall before you reach the gate. Pay ₹10 an hour, show your pass, and the attendant moves the cone for you.",
};

export const viewport: Viewport = { themeColor: "#0a0d14" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-IN">
      <body className="min-h-dvh">{children}</body>
    </html>
  );
}
