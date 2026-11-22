import type { NextRequest } from "next/server";
import { middleware } from "../route-proxy-logic";

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};

export function proxy(request: NextRequest) {
  return middleware(request);
}
