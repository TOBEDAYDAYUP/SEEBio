import { NextResponse, type NextFetchEvent, type NextRequest } from "next/server";
import { clerkClient, clerkMiddleware } from "@clerk/nextjs/server";

// Freeze membership at the start of the private beta (Toronto, Dec 20).
const cutoff = Date.parse("2026-12-20T00:33:03-05:00");
const registered = new Set<string>();

function deny(req: NextRequest, status: number) {
  const headers = { "Cache-Control": "private, no-store" };
  if (status === 401 && !req.nextUrl.pathname.startsWith("/api/") &&
      req.headers.get("accept")?.includes("text/html")) {
    return NextResponse.redirect(new URL("/sign-in", req.url), { headers });
  }
  return new NextResponse("Existing members only. Registration is closed.", { status, headers });
}

const clerkHandler = clerkMiddleware(async (auth, req) => {
  const path = req.nextUrl.pathname;
  if (path === "/sign-in" || path.startsWith("/sign-in/") || path.startsWith("/__clerk/")) return;
  const { userId } = await auth();
  if (!userId) return deny(req,401);
  if (!registered.has(userId)) {
    try {
      const user = await (await clerkClient()).users.getUser(userId);
      if (!(user.createdAt <= cutoff)) return deny(req,403);
      registered.add(userId);
    } catch { return deny(req,503); }
  }
});

export default async function proxy(req: NextRequest, evt: NextFetchEvent) {
  const path = req.nextUrl.pathname;
  if (path === "/sign-up" || path.startsWith("/sign-up/"))
    return NextResponse.redirect(new URL("/sign-in", req.url));
  if (path.startsWith("/__clerk/") && /sign_ups/i.test(decodeURIComponent(path)))
    return deny(req,403);
  if (
    process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY &&
    process.env.CLERK_SECRET_KEY
  ) {
    const response = await clerkHandler(req, evt);
    // Continue in-process on same-URL rewrites, preserving Clerk's request headers.
    const rewrite = response?.headers.get("x-middleware-rewrite");
    if (response && rewrite && (rewrite === req.url || rewrite === req.nextUrl.href)) {
      response.headers.delete("x-middleware-rewrite");
      response.headers.set("x-middleware-next", "1");
    }
    return response;
  }
  return deny(req,503);
}

export const config = {
  matcher: ["/((?!_next/static/|_next/image|brand/|favicon.ico).*)"],
};
