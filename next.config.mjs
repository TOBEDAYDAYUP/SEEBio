export default {
  env: {
    NEXT_PUBLIC_STATIC_COVERAGE: process.env.SEEBIO_STATIC === "1" ? "1" : "0",
  },
  outputFileTracingIncludes: {
    "/api/history/*": ["./database/*.sqlite"],
    "/api/coverage": ["./database/*.sqlite"],
    "/api/interpret": ["./database/*.sqlite"],
    "/api/mcts/*": ["./database/mcts.sqlite"],
    "/api/v1/**": [
      "./database/*.sqlite",
      "./data/production/**",
      "./data/verified_asset_rights.json",
    ],
  },
  outputFileTracingRoot: process.cwd(),
  ...(process.env.SEEBIO_STATIC === "1"
    ? { output: "export", trailingSlash: true }
    : {
        // Serve the same build snapshot without a large serverless JSON response.
        async rewrites() {
          return { beforeFiles: [{ source: "/api/coverage", destination: "/coverage.json" }] };
        },
      }),
  devIndicators: false,
};
