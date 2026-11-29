import { redirect } from "next/navigation";

/** Library moved to /dashboard in Prompt 3. */
export default function LibraryRedirect() {
  redirect("/dashboard");
}
