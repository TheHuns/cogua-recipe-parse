import type { Metadata } from "next";
import { Big_Shoulders, Lato, Poppins } from "next/font/google";
import { APP_DESCRIPTION, APP_TITLE } from "@/constants/app";
import "./globals.css";

const poppins = Poppins({ subsets: ["latin"], weight: "600", variable: "--font-poppins" });
const lato = Lato({ subsets: ["latin"], weight: ["400", "700"], variable: "--font-lato" });
const bigShoulders = Big_Shoulders({
  subsets: ["latin"],
  weight: "300",
  variable: "--font-big-shoulders",
  // Next has no size data for this font, so it can't build a matching fallback.
  adjustFontFallback: false,
});

export const metadata: Metadata = {
  title: APP_TITLE,
  description: APP_DESCRIPTION,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${poppins.variable} ${lato.variable} ${bigShoulders.variable}`}>
      <body className="font-body">{children}</body>
    </html>
  );
}
