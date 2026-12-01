export default {
  outputFileTracingRoot: process.cwd(),
  ...(process.env.SEEBIO_STATIC === "1"
    ? { output: "export", trailingSlash: true }
    : {}),
  devIndicators: false,
};
