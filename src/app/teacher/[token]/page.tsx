import type { Metadata } from "next";
import { TeacherClient } from "./teacher-client";

const title = "כלי למחנכים בטיול";
const description = "הקראת שמות, חלוקת חדרים וטבלת שליטה";

export async function generateMetadata({ params }: { params: Promise<{ token: string }> }): Promise<Metadata> {
  const { token } = await params;
  return {
    title,
    description,
    robots: { index: false, follow: false },
    referrer: "no-referrer", // the address is the credential
    manifest: `/api/trip-view/${encodeURIComponent(token)}/manifest`,
    appleWebApp: { capable: true, statusBarStyle: "default", title: "הטיול שלי" },
    openGraph: { title, description, type: "website", locale: "he_IL" },
    twitter: { card: "summary_large_image", title, description },
  };
}

export default function TeacherPage() {
  return <TeacherClient />;
}
