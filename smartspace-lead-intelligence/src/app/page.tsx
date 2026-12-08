import { redirect } from "next/navigation";
import { currentUser, userCount } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function Home() {
  if ((await userCount()) === 0) redirect("/setup");
  redirect((await currentUser()) ? "/dashboard" : "/login");
}
