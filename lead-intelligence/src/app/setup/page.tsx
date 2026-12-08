import { redirect } from "next/navigation";
import { AuthForm, AuthLayout } from "@/components/auth-form";
import { userCount } from "@/lib/auth";

export const dynamic = "force-dynamic";
export const metadata = { title: "Set up" };

export default async function SetupPage() {
  if ((await userCount()) > 0) redirect("/login");
  return (
    <AuthLayout title="Create the administrator" subtitle="This account manages settings and team members. Setup runs only once.">
      <AuthForm mode="setup" />
    </AuthLayout>
  );
}
