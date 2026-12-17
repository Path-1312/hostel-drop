import "../legacy.css";

/** Setup page (Swiggy sign-in, raw MCP calls). Keeps the original prototype styling. */
export default function DevLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="legacy" style={{ minHeight: "100vh" }}>
      <div className="phone">{children}</div>
    </div>
  );
}
