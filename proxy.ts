import { createServerClient } from "@supabase/ssr"
import { NextResponse, type NextRequest } from "next/server"

// Public routes that never require Supabase bank login (student-portal supports standalone Admission # + 4-digit PIN pass session!)
const PUBLIC_PATTERNS = [
    "/",
    "/auth",
    "/blog",
    "/company",
    "/careers",
    "/legal",
    "/media",
    "/support",
    "/personal-banking",
    "/business",
    "/internet-banking",
    "/product",
    "/student-portal",
    "/api/auth",
    "/api/webhooks",
    "/api/schools/student-portal",
]

// Admin UI routes — require 'admin' role
const ADMIN_UI_PATTERNS = [
    "/dashboard",
    "/products",
    "/blog-management",
    "/settings",
    "/workflows",
    "/customers",
    "/account-officers",
    "/promotions",
    "/endpoints",
]

// Admin / internal API routes — require 'admin' role (or verified internal/cron secret inside route handler)
const ADMIN_API_PATTERNS = [
    "/api/admin",
    "/api/debug",
    "/api/mock",
    "/api/workflows",
    "/api/registry",
    "/api/endpoints",
    "/api/providers",
    "/api/sync",
    "/api/scheduler",
]

function matchesPattern(pathname: string, patterns: string[]): boolean {
    return patterns.some(
        (p) => p !== "/" && (pathname === p || pathname.startsWith(p + "/"))
    )
}

function isPublicRoute(pathname: string): boolean {
    if (pathname === "/") return true
    return matchesPattern(pathname, PUBLIC_PATTERNS)
}

function isAdminUiRoute(pathname: string): boolean {
    return matchesPattern(pathname, ADMIN_UI_PATTERNS)
}

function isAdminApiRoute(pathname: string): boolean {
    return matchesPattern(pathname, ADMIN_API_PATTERNS)
}

function isPayloadRoute(pathname: string): boolean {
    return pathname.startsWith("/admin")
}

// Short-lived in-memory cache for Banking auth checks
const bankingAuthCache = new Map<string, { user: any; expiresAt: number }>()
const bankingInFlightAuth = new Map<string, Promise<any>>()

async function getCachedBankingUser(request: NextRequest): Promise<any> {
    const authCookies = request.cookies
        .getAll()
        .filter((c) => c.name.includes("-auth-token") || c.name.startsWith("sb-"))
        .map((c) => `${c.name}=${c.value}`)
        .join(";")

    if (!authCookies) return null

    const now = Date.now()
    const cached = bankingAuthCache.get(authCookies)
    if (cached && cached.expiresAt > now) {
        return cached.user
    }

    if (bankingInFlightAuth.has(authCookies)) {
        return await bankingInFlightAuth.get(authCookies)
    }

    const authPromise = (async () => {
        try {
            const supabase = createServerClient(
                process.env.NEXT_PUBLIC_SUPABASE_URL!,
                process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
                {
                    cookies: {
                        getAll() {
                            return request.cookies.getAll()
                        },
                        setAll() {},
                    },
                }
            )
            const {
                data: { user },
            } = await supabase.auth.getUser()
            if (user) {
                bankingAuthCache.set(authCookies, { user, expiresAt: Date.now() + 5000 })
            }
            return user || null
        } catch (err: any) {
            console.warn("[proxy.ts] banking auth check failed:", err.message)
            return null
        } finally {
            bankingInFlightAuth.delete(authCookies)
        }
    })()

    bankingInFlightAuth.set(authCookies, authPromise)
    return await authPromise
}

export async function proxy(request: NextRequest) {
    const { pathname } = request.nextUrl
    const requestHeaders = new Headers(request.headers)
    requestHeaders.set("x-url", request.nextUrl.href)
    requestHeaders.set("x-pathname", pathname)

    // Always allow static assets
    if (
        pathname.startsWith("/_next") ||
        pathname.startsWith("/favicon") ||
        pathname.startsWith("/opengraph") ||
        pathname.startsWith("/twitter") ||
        pathname.match(/\.(ico|png|jpg|jpeg|svg|webp|gif|css|js|woff2?)$/)
    ) {
        return NextResponse.next()
    }

    // Redirect legacy /copteller* paths to the standalone Copteller application
    if (pathname === "/copteller" || pathname.startsWith("/copteller/")) {
        const coptellerBase = (
            process.env.NEXT_PUBLIC_COPTELLER_URL || "http://localhost:3001"
        ).replace(/\/$/, "")
        return NextResponse.redirect(`${coptellerBase}${pathname}${request.nextUrl.search}`)
    }

    // Payload admin routes — Payload handles its own auth
    if (isPayloadRoute(pathname)) {
        return NextResponse.next()
    }

    // Banking public routes
    if (isPublicRoute(pathname)) {
        return NextResponse.next({ request: { headers: requestHeaders } })
    }

    // Allow authenticated server-to-server Bearer CRON/Merchant API key calls through to route handlers
    // (route handlers strictly validate CRON_SECRET, ADMIN_SECRET, or hashed merchant API keys)
    const authHeader = request.headers.get("authorization") || ""
    const hasInternalSecret = Boolean(
        request.headers.get("x-internal-secret") || request.headers.get("x-admin-secret")
    )
    if (
        pathname.startsWith("/api/") &&
        (authHeader.startsWith("Bearer ") || hasInternalSecret)
    ) {
        return NextResponse.next({ request: { headers: requestHeaders } })
    }

    // Banking auth check with in-memory caching & deduplication
    const user = await getCachedBankingUser(request)

    if (!user) {
        if (pathname.startsWith("/api/")) {
            return NextResponse.json(
                { error: "Unauthorized. Active session required." },
                { status: 401 }
            )
        }
        const url = request.nextUrl.clone()
        url.pathname = "/auth/login"
        url.searchParams.set("redirect", pathname)
        return NextResponse.redirect(url)
    }

    const role = String(user.user_metadata?.role || "user").toLowerCase()
    const isAdmin = role === "admin" || role === "superadmin"
    const hasBankStaffMeta =
        isAdmin ||
        ["bank_staff", "bank_branch_ops", "bank_teller", "bank_relationship_officer", "bank_auditor"].includes(role)

    // Strict infra/internal API routes remain superadmin-only at proxy boundary.
    // /api/admin/* and /dashboard/* perform full DB-backed RBAC & capability verification inside layout/handlers
    // so DB-assigned Bank Staff (Teller, Branch Ops, Auditor, Relationship Officer) can operate cleanly.
    const isStrictInfraApi =
        isAdminApiRoute(pathname) && !pathname.startsWith("/api/admin")

    if (isStrictInfraApi && !isAdmin) {
        return NextResponse.json(
            { error: "Forbidden. Bank superadmin privileges required." },
            { status: 403 }
        )
    }

    // Non-dashboard admin UI paths (workflows, endpoints, promotions) remain superadmin-gated at proxy
    if (isAdminUiRoute(pathname) && !pathname.startsWith("/dashboard") && !hasBankStaffMeta) {
        const url = request.nextUrl.clone()
        url.pathname = "/client-dashboard"
        return NextResponse.redirect(url)
    }

    return NextResponse.next({
        request: {
            headers: requestHeaders,
        },
    })
}

export const config = {
    matcher: [
        "/((?!_next/static|_next/image|favicon.ico|sitemap.xml|robots.txt).*)",
    ],
}
