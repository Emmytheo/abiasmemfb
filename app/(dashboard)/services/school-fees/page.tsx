"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { GenericDataTable } from "@/components/data-table";
import { api, Transaction } from "@/lib/api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { GraduationCap, ArrowRight } from "lucide-react";

export default function SchoolFeesPage() {
    const [data, setData] = useState<Transaction[]>([]);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        api.getTransactionsByCategory("School Fees").then((txs) => {
            setData(txs);
            setLoading(false);
        });
    }, []);

    if (loading) return <div className="p-8">Loading school fees...</div>;

    return (
        <div className="w-full min-w-0 space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
            <div className="rounded-2xl border border-primary/25 bg-primary/5 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                    <div className="h-10 w-10 rounded-xl bg-primary text-primary-foreground flex items-center justify-center shrink-0">
                        <GraduationCap className="h-5 w-5" />
                    </div>
                    <div className="min-w-0">
                        <p className="text-sm font-black truncate">School Manager & Campus Cashless Banking Suite</p>
                        <p className="text-xs text-muted-foreground">Manage partner schools, Parent → Child pocket sub-accounts, term fee invoices, campus POS shops, and student NFC cards.</p>
                    </div>
                </div>
                <Button size="sm" asChild className="font-bold whitespace-nowrap shrink-0">
                    <Link href="/dashboard/schools">
                        Open School Manager <ArrowRight className="h-3.5 w-3.5 ml-1.5" />
                    </Link>
                </Button>
            </div>
            <GenericDataTable
                title="School Fees Payments"
                description="Monitor all customer school fees payments."
                data={data}
                searchPlaceholder="Search by reference..."
                searchKey="reference"
                columns={[
                    { header: "Reference", accessorKey: "reference" },
                    { header: "Amount", accessorKey: "amount", cell: (item) => `₦${item.amount.toLocaleString()}` },
                    { header: "Type", accessorKey: "type", cell: (item) => <span className="uppercase text-xs font-bold">{item.type}</span> },
                    {
                        header: "Status",
                        accessorKey: "status",
                        cell: (item) => (
                            <Badge variant={item.status === 'successful' ? 'default' : item.status === 'pending' ? 'outline' : 'destructive'} className="capitalize">
                                {item.status}
                            </Badge>
                        )
                    },
                    { header: "Date", accessorKey: "created_at", cell: (item) => new Date(item.created_at).toLocaleDateString() },
                ]}
                gridRenderItem={(item) => (
                    <div key={item.id} className="border rounded-lg p-4 bg-background shadow-sm hover:shadow-md transition-shadow">
                        <div className="flex justify-between items-start mb-2">
                            <h3 className="font-semibold">{item.reference}</h3>
                            <Badge variant={item.status === 'successful' ? 'default' : item.status === 'pending' ? 'outline' : 'destructive'} className="capitalize">
                                {item.status}
                            </Badge>
                        </div>
                        <div className="text-xl font-bold mb-1">₦{item.amount.toLocaleString()}</div>
                        <p className="text-xs text-muted-foreground">User ID: {item.user_id}</p>
                    </div>
                )}
            />
        </div>
    );
}
