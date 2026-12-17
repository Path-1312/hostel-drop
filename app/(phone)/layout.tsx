import Stage from "@/components/stage/Stage";

/** Every student screen renders inside the phone frame, next to the MCP rail. */
export default function PhoneLayout({ children }: { children: React.ReactNode }) {
  return <Stage>{children}</Stage>;
}
