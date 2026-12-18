import { Bricolage_Grotesque } from "next/font/google";
import { BundleBoard } from "@/components/BundleBoard";

// Same display face as the homepage; Kohra headings read --font-display.
const display = Bricolage_Grotesque({
  subsets: ["latin"],
  variable: "--font-display",
  axes: ["wdth", "opsz"],
});

export default function DispatchPage() {
  return (
    <div className={display.variable}>
      <BundleBoard />
    </div>
  );
}
