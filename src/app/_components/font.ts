import { Instrument_Sans } from "next/font/google";

// Self-hosted by next/font at build time: no font request leaves the app at runtime. Variable weight covers 400–700.
// Shared by the root layout and the global error page, which replaces it.
export const instrumentSans = Instrument_Sans({ subsets: ["latin"], variable: "--font-instrument-sans", display: "swap" });
