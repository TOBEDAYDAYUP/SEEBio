import { auth } from "@clerk/nextjs/server";
export async function account() {
  if (
    !process.env.CLERK_SECRET_KEY ||
    !process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY
  )
    return null;
  return (await auth()).userId;
}
