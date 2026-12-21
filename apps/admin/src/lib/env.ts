/** Build-time public configuration. NEXT_PUBLIC_* values are inlined by Next at build time. */
export const env = {
  apiUrl: (process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000").replace(/\/+$/, ""),
  googleClientId: process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID || "",
  devLogin: process.env.NEXT_PUBLIC_DEV_LOGIN === "true",
};
