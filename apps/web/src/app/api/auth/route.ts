import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { hashPassword, verifyPassword, signToken, parseAuthToken } from "@/lib/auth";

export async function GET(request: Request) {
  const tokenPayload = await parseAuthToken(request);
  if (!tokenPayload) {
    return NextResponse.json(
      { success: false, message: "Authentication required." },
      { status: 401 },
    );
  }

  const user = await prisma.user.findUnique({
    where: { id: tokenPayload.userId },
    select: { id: true, email: true, name: true, role: true, isActive: true },
  });

  if (!user) {
    return NextResponse.json(
      { success: false, message: "User not found." },
      { status: 404 },
    );
  }

  return NextResponse.json({ success: true, data: user }, { status: 200 });
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const action = typeof body?.action === "string" ? body.action.trim().toLowerCase() : "login";
    const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
    const password = typeof body?.password === "string" ? body.password : "";
    const name = typeof body?.name === "string" ? body.name.trim() : null;

    if (!email || !password) {
      return NextResponse.json(
        { success: false, message: "email and password are required." },
        { status: 400 },
      );
    }

    if (action === "register") {
      const existing = await prisma.user.findUnique({ where: { email } });
      if (existing) {
        return NextResponse.json(
          { success: false, message: "Email is already registered." },
          { status: 409 },
        );
      }

      const user = await prisma.user.create({
        data: {
          email,
          passwordHash: hashPassword(password),
          name,
          role: "USER",
        },
      });

      const token = signToken({ userId: user.id, email: user.email });
      return NextResponse.json(
        {
          success: true,
          message: "Registration successful.",
          data: { user: { id: user.id, email: user.email, name: user.name, role: user.role }, token },
        },
        { status: 201 },
      );
    }

    const user = await prisma.user.findUnique({ where: { email } });
    if (!user || !user.passwordHash || !verifyPassword(password, user.passwordHash)) {
      return NextResponse.json(
        { success: false, message: "Invalid email or password." },
        { status: 401 },
      );
    }

    const token = signToken({ userId: user.id, email: user.email });
    return NextResponse.json(
      {
        success: true,
        message: "Login successful.",
        data: { user: { id: user.id, email: user.email, name: user.name, role: user.role }, token },
      },
      { status: 200 },
    );
  } catch (error) {
    console.error("Auth route failed:", error);
    return NextResponse.json(
      { success: false, message: "Authentication failed." },
      { status: 500 },
    );
  }
}
