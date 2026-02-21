import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "CBCT Scan Browser",
  description: "Browse and annotate CBCT scans",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="antialiased">{children}</body>
    </html>
  );
}


