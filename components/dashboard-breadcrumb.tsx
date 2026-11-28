"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronRight, Home } from "lucide-react";
import {
    Breadcrumb,
    BreadcrumbItem,
    BreadcrumbLink,
    BreadcrumbList,
    BreadcrumbPage,
    BreadcrumbSeparator,
    BreadcrumbEllipsis,
} from "@/components/ui/breadcrumb";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useIsMobile } from "@/hooks/use-mobile";

export function DashboardBreadcrumb() {
    const pathname = usePathname();
    const isMobile = useIsMobile();

    const segments = (pathname || "").split('/').filter(Boolean);

    if (segments.length === 0) return null;

    // Helper to format segments
    const formatSegment = (segment: string) => {
        return segment
            .split('-')
            .map(word => word.charAt(0).toUpperCase() + word.slice(1))
            .join(' ');
    };

    // Route-aware home href (clients return to /client-dashboard, admins to /dashboard)
    const isClientRoute =
        segments[0] === "client-dashboard" ||
        segments[0] === "my-cards" ||
        segments[0] === "my-products" ||
        segments[0] === "my-loans" ||
        segments[0] === "esusu" ||
        segments[0] === "merchant" ||
        segments[0] === "agency" ||
        segments[0] === "agent" ||
        segments[0] === "pay" ||
        segments[0] === "explore" ||
        segments[0] === "applications" ||
        segments[0] === "school-manager" ||
        segments[0] === "school-pos" ||
        segments[0] === "school-office" ||
        segments[0] === "campus-vendor" ||
        segments[0] === "student-portal";
    const homeHref = isClientRoute ? "/client-dashboard" : "/dashboard";

    // Skip the word "dashboard" or "client-dashboard" if it's the first segment to prevent Home > Dashboard > Dashboard
    const isBaseSegment = segments[0] === "dashboard" || segments[0] === "client-dashboard";
    const displaySegments = isBaseSegment ? segments.slice(1) : segments;

    // Determine if we need to truncate based on device and length
    const ITEMS_TO_DISPLAY = isMobile ? 2 : 4;
    const shouldTruncate = displaySegments.length > ITEMS_TO_DISPLAY;

    return (
        <Breadcrumb className="flex w-full min-w-0">
            <BreadcrumbList className="flex-nowrap whitespace-nowrap overflow-hidden">
                <BreadcrumbItem>
                    <BreadcrumbLink asChild>
                        <Link href={homeHref} className="flex items-center gap-1.5 text-muted-foreground hover:text-foreground transition-colors">
                            <Home className="h-3.5 w-3.5" />
                            {displaySegments.length === 0 && (
                                <span className="text-xs font-bold text-foreground">
                                    {isClientRoute ? "Overview" : "Command Center"}
                                </span>
                            )}
                            <span className="sr-only">Home</span>
                        </Link>
                    </BreadcrumbLink>
                </BreadcrumbItem>

                {shouldTruncate ? (
                    <>
                        <BreadcrumbSeparator>
                            <ChevronRight className="h-3.5 w-3.5" />
                        </BreadcrumbSeparator>
                        <BreadcrumbItem>
                            <DropdownMenu>
                                <DropdownMenuTrigger className="flex items-center gap-1 outline-none">
                                    <BreadcrumbEllipsis className="h-4 w-4" />
                                    <span className="sr-only">Toggle menu</span>
                                </DropdownMenuTrigger>
                                <DropdownMenuContent align="start">
                                    {displaySegments.slice(0, -1).map((segment, index) => {
                                        const originalIndex = isBaseSegment ? index + 1 : index;
                                        const path = `/${segments.slice(0, originalIndex + 1).join('/')}`;
                                        return (
                                            <DropdownMenuItem key={path} asChild>
                                                <Link href={path}>{formatSegment(segment)}</Link>
                                            </DropdownMenuItem>
                                        );
                                    })}
                                </DropdownMenuContent>
                            </DropdownMenu>
                        </BreadcrumbItem>
                        <BreadcrumbSeparator>
                            <ChevronRight className="h-3.5 w-3.5" />
                        </BreadcrumbSeparator>
                        <BreadcrumbItem>
                            <BreadcrumbPage className="max-w-[80px] sm:max-w-[200px] truncate">
                                {formatSegment(displaySegments[displaySegments.length - 1])}
                            </BreadcrumbPage>
                        </BreadcrumbItem>
                    </>
                ) : (
                    displaySegments.map((segment, index) => {
                        const isLast = index === displaySegments.length - 1;
                        const originalIndex = isBaseSegment ? index + 1 : index;
                        const path = `/${segments.slice(0, originalIndex + 1).join('/')}`;

                        return (
                            <React.Fragment key={path}>
                                <BreadcrumbSeparator>
                                    <ChevronRight className="h-3.5 w-3.5" />
                                </BreadcrumbSeparator>
                                <BreadcrumbItem>
                                    {isLast ? (
                                        <BreadcrumbPage className="max-w-[80px] sm:max-w-[200px] truncate">{formatSegment(segment)}</BreadcrumbPage>
                                    ) : (
                                        <BreadcrumbLink asChild>
                                            <Link href={path} className="max-w-[80px] sm:max-w-[200px] truncate">{formatSegment(segment)}</Link>
                                        </BreadcrumbLink>
                                    )}
                                </BreadcrumbItem>
                            </React.Fragment>
                        );
                    })
                )}
            </BreadcrumbList>
        </Breadcrumb>
    );
}
