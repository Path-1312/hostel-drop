import { redirect } from "next/navigation";

// Step 1: the app opens on the MCP connection page. Step 3 replaces this with S2 Home.
export default function Index() {
  redirect("/dev");
}
