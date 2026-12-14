import type { Metadata, Viewport } from "next";
import "./globals.css";
import DemoBar from "@/components/DemoBar";

export const metadata: Metadata = {
  title: "Hostel Drop",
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
    <html lang="en">
      <body>
        <div className="phone">
          <DemoBar />
          {children}
        </div>
      </body>
    </html>
  );
}
