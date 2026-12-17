import "../legacy.css";
import DemoBar from "@/components/DemoBar";

/** Rider run sheet (not in the video; the presenter panel covers the hand-off). Original styling. */
export default function RiderLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="legacy" style={{ minHeight: "100vh" }}>
      <div className="phone">
        <DemoBar />
        {children}
      </div>
    </div>
  );
}
