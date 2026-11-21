const { execSync } = require("child_process");
const fs = require("fs");
const path = require("path");

// 1. Ensure Supabase environment variables are present for Expo export
const defaultUrl = "https://qvqfpwxtujzjffwckhlx.supabase.co";
const defaultKey = "sb_publishable_U_R0JqN_-ixjeY7s2fvoKg_2nS73Hwy";

process.env.EXPO_PUBLIC_SUPABASE_URL =
  process.env.EXPO_PUBLIC_SUPABASE_URL || defaultUrl;
process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY =
  process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY || defaultKey;
process.env.EXPO_NO_TELEMETRY = "1";

console.log("Building Expo web export...");
console.log("Supabase URL configured:", Boolean(process.env.EXPO_PUBLIC_SUPABASE_URL));

// 2. Run expo export
execSync("npx expo export", {
  stdio: "inherit",
  env: process.env,
});

// 3. Post-process dist folder:
// Cloudflare Pages ignores any directory named `node_modules`.
// Expo outputs icon fonts into `dist/assets/node_modules/...`.
// Rename `dist/assets/node_modules` to `dist/assets/vendor-assets` and update all references.
const distDir = path.resolve(__dirname, "../dist");
const nodeModulesInAssets = path.join(distDir, "assets", "node_modules");
const vendorAssets = path.join(distDir, "assets", "vendor-assets");

if (fs.existsSync(nodeModulesInAssets)) {
  if (fs.existsSync(vendorAssets)) {
    fs.rmSync(vendorAssets, { recursive: true, force: true });
  }
  fs.renameSync(nodeModulesInAssets, vendorAssets);
  console.log("Renamed dist/assets/node_modules -> dist/assets/vendor-assets");
}

function updateReferences(dir) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      updateReferences(fullPath);
    } else if (/\.(html|js|json|css|map)$/.test(entry.name)) {
      let content = fs.readFileSync(fullPath, "utf8");
      if (content.includes("assets/node_modules") || content.includes("assets\\node_modules")) {
        content = content
          .split("assets/node_modules").join("assets/vendor-assets")
          .split("assets\\node_modules").join("assets/vendor-assets");
        fs.writeFileSync(fullPath, content, "utf8");
      }
    }
  }
}

if (fs.existsSync(distDir)) {
  updateReferences(distDir);
  console.log("Updated asset paths in dist for Cloudflare Pages.");

  // Cloudflare Pages serves 404.html for unmatched routes
  const notFoundHtml = path.join(distDir, "+not-found.html");
  const error404Html = path.join(distDir, "404.html");
  if (fs.existsSync(notFoundHtml)) {
    fs.copyFileSync(notFoundHtml, error404Html);
    console.log("Created 404.html from +not-found.html for Cloudflare Pages.");
  }
}
