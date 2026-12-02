import { NextResponse } from "next/server";
import { closeSession } from "@/lib/postgres/session";

export async function POST(request: Request) {
  await closeSession();
  return NextResponse.redirect(new URL("/login", request.url), { status: 303 });
}
