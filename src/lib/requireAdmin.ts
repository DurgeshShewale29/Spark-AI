import { currentUser } from "@clerk/nextjs/server";
import { connectToDB } from "@/lib/db";
import AdminUser from "@/models/AdminUser";

export async function requireAdmin() {
  const user = await currentUser();
  if (!user) {
    return { ok: false as const, status: 401 as const, error: "Unauthorized" };
  }

  const email = user.emailAddresses[0]?.emailAddress?.toLowerCase();
  if (!email) {
    return { ok: false as const, status: 400 as const, error: "No email on account" };
  }

  await connectToDB();
  const admin = await AdminUser.findOne({ email });
  if (!admin) {
    return { ok: false as const, status: 403 as const, error: "Admin access required" };
  }

  return { ok: true as const, user, email, admin };
}
