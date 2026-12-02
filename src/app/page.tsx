import { redirect } from "next/navigation";
import { createClient } from "@/lib/postgres/server";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const store = await createClient();
  if (!store) redirect("/login");
  const { data: { user } } = await store.auth.getUser();
  if (!user) redirect("/login");
  redirect("/dashboard");
}
