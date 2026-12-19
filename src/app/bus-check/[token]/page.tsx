import type { Metadata } from "next";
import { InspectorClient } from "./inspector-client";

const title = "בדיקת אוטובוסים לפני היציאה לטיול";
const description = "תיק טיול";

export const metadata: Metadata = {
  title,
  description,
  robots: { index: false, follow: false },
  referrer: "no-referrer", // the address is the credential
  openGraph: { title, description, type: "website", locale: "he_IL" },
  twitter: { card: "summary_large_image", title, description },
};

export default function BusCheckPage() {
  return <InspectorClient />;
}
