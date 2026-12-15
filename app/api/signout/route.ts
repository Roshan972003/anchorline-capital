import { NextResponse } from "next/server";
import { cookieSettings, SESSION_COOKIE } from "@/lib/auth";
import { appOrigin } from "@/lib/config";

export async function POST(request:Request) {
  if (request.headers.get("origin") !== appOrigin()) return new Response(null,{status:403});
  const response=NextResponse.redirect(new URL("/",appOrigin()),303);
  response.cookies.set(SESSION_COOKIE,"",cookieSettings(0));
  return response;
}
