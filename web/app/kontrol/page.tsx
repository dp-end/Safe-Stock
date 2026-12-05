import type { Metadata } from "next";
import CheckAccount from "@/components/CheckAccount";

export const metadata: Metadata = {
  title: "Param içeride mi? · Canlı Rezerv Kanıtı",
};

export default function KontrolPage() {
  return <CheckAccount />;
}
