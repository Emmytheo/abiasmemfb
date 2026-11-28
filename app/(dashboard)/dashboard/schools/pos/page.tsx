"use client"

import Link from "next/link"
import { ArrowLeft } from "lucide-react"
import { Button } from "@/components/ui/button"
import { BankPageHeader } from "@/components/banking/page-header"
import { CampusPosTerminal } from "@/components/banking/school-manager/CampusPosTerminal"

export default function AdminCampusPosPage() {
    return (
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-6 w-full min-w-0 space-y-6">
            <BankPageHeader
                badge="Campus Cashless POS Kiosk"
                livePill="Web NFC · USB RFID · Signed QR Ready"
                liveTone="emerald"
                title="Campus Shop Point-of-Sale Terminal"
                subtitle="Direct pocket-money sub-account billing for school cafeterias, tuckshops, and campus bookshops with contactless NFC/RFID tap validation and real-time parental limit checks."
                actions={
                    <Button size="sm" variant="outline" asChild className="h-9 whitespace-nowrap shrink-0 font-bold">
                        <Link href="/dashboard/schools">
                            <ArrowLeft className="h-3.5 w-3.5 mr-1.5" /> Back to School Manager
                        </Link>
                    </Button>
                }
            />
            <CampusPosTerminal />
        </div>
    )
}
