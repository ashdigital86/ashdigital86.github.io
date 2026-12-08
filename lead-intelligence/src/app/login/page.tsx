import { redirect } from "next/navigation";
import { AuthForm, AuthLayout } from "@/components/auth-form";
import { currentUser, userCount } from "@/lib/auth";

export const dynamic = "force-dynamic";
export const metadata = { title: "Sign in" };

export default async function LoginPage() {
  if ((await userCount()) === 0) redirect("/setup");
  if (await currentUser()) redirect("/dashboard");
  return (
    <AuthLayout title="Sign in" subtitle="Use the account your administrator created for you.">
      <AuthForm mode="login" />
    </AuthLayout>
  );
}
