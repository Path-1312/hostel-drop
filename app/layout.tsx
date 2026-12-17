import type { Metadata, Viewport } from "next";
import { DM_Sans } from "next/font/google";
import "./app.css";

const dm = DM_Sans({ subsets: ["latin"], weight: ["400", "500", "600", "700", "800"], variable: "--font-dm" });

export const metadata: Metadata = {
  title: "Swiggy · Hostel Drop",
  description: "Swiggy Hostel Drop prototype - Team Late Night Bytes, IIT Gandhinagar",
  robots: { index: false, follow: false }, // private: do not publish without Swiggy approval
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#FC8019",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={dm.variable}>
      <body>{children}</body>
    </html>
  );
}
