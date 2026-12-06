import { redirect } from "next/navigation";

export default function JobsRoute() {
  redirect("/admin?view=jobs");
}
