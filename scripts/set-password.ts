// Sets a user's password directly, skipping the 10-character rule the sign-up forms use.
//
//   npm run set-password -- you@example.com "new password"

import { eq } from "drizzle-orm";
import { db, pool } from "@/db";
import { users } from "@/db/schema";
import { hashPassword } from "@/lib/auth/crypto";

async function main() {
  const [email, password] = process.argv.slice(2);
  if (!email || !password) throw new Error('Usage: set-password <email> "<password>"');
  const updated = await db
    .update(users)
    .set({ passwordHash: await hashPassword(password) })
    .where(eq(users.email, email.trim().toLowerCase()))
    .returning({ id: users.id });
  if (!updated.length) throw new Error(`No user with email ${email}`);
  console.log(`Password set for ${email}`);
}

main()
  .catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
