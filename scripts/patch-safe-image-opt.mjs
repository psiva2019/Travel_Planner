import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const STUB_PACKAGES = [
  "@next/safe-image-optimization-freebsd-wasm",
  "@next/safe-image-optimization-webcontainers-wasm",
  "@next/safe-image-optimization-wasm32",
];

const root = process.cwd();

for (const pkg of STUB_PACKAGES) {
  const dir = join(root, "node_modules", pkg);
  if (existsSync(join(dir, "package.json"))) continue;

  mkdirSync(dir, { recursive: true });
  writeFileSync(
    join(dir, "package.json"),
    JSON.stringify(
      {
        name: pkg,
        version: "0.0.0-stub",
        main: "index.js",
      },
      null,
      2
    )
  );
  writeFileSync(
    join(dir, "index.js"),
    "module.exports = '';\n"
  );
}
