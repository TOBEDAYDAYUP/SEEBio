import { NextResponse, type NextFetchEvent, type NextRequest } from "next/server";
import { clerkMiddleware } from "@clerk/nextjs/server";

const clerkHandler = clerkMiddleware();

export default async function proxy(req: NextRequest, evt: NextFetchEvent) {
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
  return NextResponse.next();
}

export const config = {
  matcher: [
    "/__clerk/:path*",
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    "/(api|trpc)(.*)",
  ],
};
