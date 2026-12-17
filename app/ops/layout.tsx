import "./ops.css";

export const metadata = { title: "Swiggy Ops · Hostel Drop" };

export default function OpsLayout({ children }: { children: React.ReactNode }) {
  return <div className="ops">{children}</div>;
}
