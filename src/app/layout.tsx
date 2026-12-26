import type { Metadata } from "next";
import "./globals.css";
import { Great_Vibes } from "next/font/google";
const manuscriptFont = Great_Vibes({weight:"400",subsets:["latin"],variable:"--study-manuscript-font",display:"swap"});
import WorkspaceRoot from "../components/WorkspaceRoot";
import ConfirmDialogHost from "../components/ConfirmDialog";
import InputModality from "../components/InputModality";
import PWARegister from "../components/PWARegister";

export const metadata: Metadata = {
  title: "Nexus",
  description: "Local-first, cross-platform knowledge workspace",
  icons: { apple: "/icons/apple-touch-icon.png" },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-TW">
      <body className={`h-full antialiased ${manuscriptFont.variable}`}><InputModality/><WorkspaceRoot>{children}</WorkspaceRoot><ConfirmDialogHost/><PWARegister/></body>
    </html>
  );
}
