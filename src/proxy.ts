import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";

// Make the home page and API routes public so Guest mode works
const isPublicRoute = createRouteMatcher(["/", "/api/(.*)"]);

export default clerkMiddleware(async (auth, req) => {
  if (process.env.NODE_ENV === "development" && process.env.DEBUG_PROXY === "1") {
    console.log("[proxy]", req.nextUrl.pathname);
  }
  if (!isPublicRoute(req)) {
    await auth.protect();
  }
});

export const config = {
  matcher: ["/((?!.*\\..*|_next).*)", "/", "/(api|trpc)(.*)"],
};
