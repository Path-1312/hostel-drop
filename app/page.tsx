import { redirect } from "next/navigation";

// Step 2: the app opens on Drop Buddy. Step 3 replaces this with S2 Home.
export default function Index() {
  redirect("/buddy");
}
