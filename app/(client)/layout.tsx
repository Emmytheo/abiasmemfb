import { ClientSidebar } from "@/components/client-sidebar";
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { Separator } from "@/components/ui/separator";
import { ThemeCustomizer } from "@/components/theme-customizer";
import { DashboardBreadcrumb } from "@/components/dashboard-breadcrumb";
import { CommandPalette } from "@/components/command-palette";
import { ClientMobileDock } from "@/components/client-mobile-dock";
import { ActivePersonaBanner } from "@/components/access/ActivePersonaBanner";
import { createClient } from "@/lib/supabase/server";
import { resolveEffectiveAccess } from "@/lib/auth/access-engine";
import { redirect } from "next/navigation";
import type { AppRole } from "@/lib/auth/roles";
import { api } from "@/lib/api";
import { headers } from "next/headers";
import { ScopeProvider } from "@/context/scope-context";

export const dynamic = 'force-dynamic';

export default async function ClientLayout({ children }: { children: React.ReactNode }) {
    const headersList = await headers();
    const pathname = headersList.get("x-pathname") || "";
    const isStudentPortalRoute = pathname === "/student-portal" || pathname.startsWith("/student-portal/");

    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();

    // Standalone Kid / Student Kiosk Access on /student-portal (Admission # + 4-Digit Student PIN — NO full bank account needed!)
    if (!user) {
        if (isStudentPortalRoute) {
            return (
                <ScopeProvider role="client">
                    <div className="min-h-screen ambient-mesh flex flex-col">
                        <header className="sticky top-0 z-40 flex h-14 items-center justify-between border-b border-border/70 bg-background/85 px-4 sm:px-6 backdrop-blur-xl">
                            <div className="flex items-center gap-2.5">
                                <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-pink-600 text-white text-xs font-black">
                                    SP
                                </span>
                                <span className="text-sm font-black tracking-tight">Student Pocket Companion</span>
                                <span className="hidden sm:inline-flex rounded-full bg-pink-500/10 border border-pink-500/20 px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-pink-600">
                                    Kid-Safe Pass Mode
                                </span>
                            </div>
                            <a
                                href="/auth/login"
                                className="text-xs font-bold text-muted-foreground hover:text-foreground transition-colors"
                            >
                                Parent / Staff Sign In →
                            </a>
                        </header>
                        <main className="flex-1 px-3 py-5 sm:p-8">
                            <div className="mx-auto max-w-5xl w-full">{children}</div>
                        </main>
                    </div>
                </ScopeProvider>
            );
        }
        redirect("/auth/login");
    }

    const isOnboardingPage = pathname === "/onboarding" || pathname.startsWith("/onboarding/");
    const isSchoolEcosystemRoute =
        pathname.startsWith("/school-office") ||
        pathname.startsWith("/school-manager") ||
        pathname.startsWith("/campus-vendor") ||
        pathname.startsWith("/student-portal") ||
        pathname.startsWith("/school-pos");

    const accessCtx = await resolveEffectiveAccess().catch(() => null);
    let role: AppRole = (user.user_metadata?.role as AppRole) || "user";
    const isAdminOrStaffUser =
        role === "admin" ||
        (user.user_metadata?.role as string) === "superadmin" ||
        Boolean(accessCtx?.isRealBankStaff) ||
        Boolean(accessCtx?.isDelegated) ||
        Boolean(accessCtx?.profiles.some((p) => !p.isSimulated && ["business_admin", "business_finance", "business_cashier", "business_developer", "business_viewer", "school_principal", "school_bursar", "school_registrar", "school_welfare", "shop_owner", "shop_cashier"].includes(p.personaRole)));

    const customer = isAdminOrStaffUser
        ? null
        : await api.getCustomerBySupabaseId(user.id).catch(() => null);

    const hasCoreBanking = !!customer?.qore_customer_id;
    const onboardingStatus = isAdminOrStaffUser ? "completed" : (customer?.onboarding_status || "pending");
    const isSkipped = onboardingStatus === "skipped";
    const isCompleted = isAdminOrStaffUser || onboardingStatus === "completed" || hasCoreBanking;
    const hasVerifiedIdentity = !!customer?.bvn;

    // Guard: Only redirect pure retail users who haven't started KYC (never hijack Bank Staff, Business Staff, School Offices, Vendors, or Students)
    if (!isAdminOrStaffUser && !isSchoolEcosystemRoute && !isCompleted && !isSkipped && !hasVerifiedIdentity && !isOnboardingPage) {
        redirect("/onboarding");
    }

    if (!isAdminOrStaffUser && isCompleted && isOnboardingPage) {
        redirect("/client-dashboard");
    }

    if (role === "user" && !isSchoolEcosystemRoute) {
        const [accounts, loans] = await Promise.all([
            api.getUserAccounts(user.id).catch(() => []),
            api.getUserLoans(user.id).catch(() => [])
        ]);
        if (accounts.length > 0 || loans.length > 0) {
            role = "customer";
        }
    }

    const serviceCategories = isOnboardingPage
        ? []
        : await api.getServiceCategories().catch(() => []);

    const userName = user.user_metadata?.full_name || user.user_metadata?.name || user.email?.split("@")[0] || "User";
    const userEmail = user.email || "";
    const initials = userName.split(" ").map((n: string) => n[0]).join("").toUpperCase().slice(0, 2);

    return (
        <SidebarProvider>
            <ScopeProvider role="client">
                {!isOnboardingPage && (
                    <ClientSidebar
                        variant="inset"
                        userRole={role}
                        userName={userName}
                        userEmail={userEmail}
                        serviceCategories={serviceCategories}
                        onboardingStatus={onboardingStatus as any}
                    />
                )}
                <SidebarInset className="ambient-mesh">
                    {!isOnboardingPage && (
                        <header className="sticky top-0 z-50 flex h-16 shrink-0 items-center justify-between gap-3 border-b border-border/70 bg-background/80 px-4 sm:px-6 backdrop-blur-xl transition-all duration-300">
                            <div className="flex items-center gap-3 min-w-0">
                                <SidebarTrigger className="-ml-1 hover:bg-muted/60 transition-colors" />
                                <Separator orientation="vertical" className="h-5 opacity-50" />
                                <DashboardBreadcrumb />
                            </div>

                            <div className="flex items-center gap-2 sm:gap-3 shrink-0">
                                <CommandPalette role="client" />
                                <div className="hidden sm:block">
                                    <ThemeCustomizer />
                                </div>
                                <div className="flex items-center gap-2 border border-border/80 rounded-full pl-1.5 pr-2.5 py-1 bg-card/80 shadow-sm">
                                    <div className="h-6 w-6 rounded-full bg-primary flex items-center justify-center text-[10px] text-primary-foreground font-black shadow-sm shrink-0">
                                        {initials}
                                    </div>
                                    <span className="hidden sm:inline text-xs font-bold text-foreground max-w-[120px] truncate">{userName}</span>
                                </div>
                            </div>
                        </header>
                    )}

                    <ActivePersonaBanner />

                    <main className="flex-1 overflow-auto px-2 p-4 md:p-8 pb-24 md:pb-8">
                        <div className="mx-auto max-w-7xl w-full animate-in fade-in duration-500">
                            {children}
                        </div>
                    </main>

                    {!isOnboardingPage && <ClientMobileDock />}
                </SidebarInset>
            </ScopeProvider>
        </SidebarProvider>
    );
}
