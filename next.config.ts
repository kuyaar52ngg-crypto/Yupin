import type {NextConfig} from "next";
const config: NextConfig = {
  poweredByHeader: false,
  devIndicators: false,
  agentRules: false,
  experimental: {agentUpgrade:false},
  logging: {incomingRequests:{ignore:[/^\/(?:api\/)?(?:track|request|requests)\//]}},
  serverExternalPackages: ["pg", "sharp", "exceljs", "yauzl"],
  async headers() {
    return [{source: "/:path*", headers: [
      {key:"Referrer-Policy", value:"no-referrer"},
      {key:"X-Content-Type-Options", value:"nosniff"},
      {key:"X-Frame-Options", value:"DENY"},
    ]},{source:"/buyer/preview",headers:[{key:"X-Frame-Options",value:"SAMEORIGIN"}]}];
  },
  async redirects() {
    return [{source: "/static/catalog/:path*", destination: "/catalog/:path*", permanent:true}];
  },
};
export default config;
