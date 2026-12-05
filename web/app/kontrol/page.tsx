import type { Metadata } from "next";
import CheckAccount from "@/components/CheckAccount";

export const metadata: Metadata = {
  title: "Param içeride mi? · Safe Stock",
};

export default function KontrolPage() {
  return <CheckAccount />;
}
