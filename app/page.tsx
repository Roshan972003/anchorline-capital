import { redirect } from "next/navigation";

// The public, read-only assessment dashboard is the default landing page; administrative sign-in lives at /admin.
export default function Home() {
  redirect("/assessment/investment");
}
