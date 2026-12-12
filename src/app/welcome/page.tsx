import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Welcome } from "@/components/account/Welcome";
import { getCategories } from "@/lib/data";
import { getSessionUser } from "@/lib/supabase/server";
import { safeNext } from "@/lib/safe-next";

export const metadata: Metadata = { title: "Welcome" };

export default async function WelcomePage({ searchParams }: PageProps<"/welcome">) {
  const sp = await searchParams;
  const next = safeNext(sp.next, "/explore");
  const { supabase, user } = await getSessionUser();
  if (!supabase) redirect("/");
  if (!user) redirect("/login?next=/welcome");
  const [{ data }, categories] = await Promise.all([supabase.from("profiles").select("display_name").eq("id", user.id).single(), getCategories()]);

  return (
    <div className="shell pb-10 pt-28 md:pt-36">
      <Welcome next={next} name={data?.display_name ?? ""} categories={categories} />
    </div>
  );
}
