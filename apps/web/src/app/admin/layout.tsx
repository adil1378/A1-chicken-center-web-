import React from "react";
import { AdminAuthProvider } from "@/context/AdminAuthContext";
import { AdminLayoutClient } from "@/components/admin/AdminLayoutClient";

export const metadata = {
  title: "Admin Dashboard | A1 Chicken Center",
  description: "Management and operations dashboard for A1 Chicken Center",
};

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <AdminAuthProvider>
      <AdminLayoutClient>{children}</AdminLayoutClient>
    </AdminAuthProvider>
  );
}
