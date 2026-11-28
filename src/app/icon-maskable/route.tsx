import { ImageResponse } from "next/og";
import { BrandIcon } from "@/lib/brand-icon";

/** Android adaptive icon: the mark sits inside the 80% safe zone so any mask shape keeps it whole. */
export function GET() {
  return new ImageResponse(<BrandIcon size={512} padding={120} />, { width: 512, height: 512 });
}
