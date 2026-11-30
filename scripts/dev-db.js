#!/usr/bin/env node
/**
 * Local database development helper for Kuripot.
 *
 * Docker is not available in this environment, so `supabase start` cannot run
 * a fully local Supabase stack. Instead, the local dev server connects to your
 * existing remote Supabase project (configured in .env), and this script wraps
 * Supabase CLI commands that operate directly against the remote database.
 *
 * Usage:
 *   node scripts/dev-db.js status      # Check .env config + remote DB reachability
 *   node scripts/dev-db.js diff        # Diff local migrations vs remote schema
 *   node scripts/dev-db.js push        # Push local migrations to remote Supabase
 *   node scripts/dev-db.js pull        # Pull remote schema into local migrations
 */

const { execSync } = require("child_process");
const path = require("path");
const fs = require("fs");

// Load .env and .env.local into process.env (simple dotenv parser).
// .env.local values override .env values (standard local-dev convention).
function loadEnvFile(envPath) {
  if (!fs.existsSync(envPath)) return {};
  const content = fs.readFileSync(envPath, "utf8");
  const vars = {};
  for (const line of content.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    // Strip surrounding quotes
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    vars[key] = value;
  }
  return vars;
}

const root = path.resolve(__dirname, "..");
const envVars = { ...loadEnvFile(path.join(root, ".env")), ...loadEnvFile(path.join(root, ".env.local")) };
for (const [key, value] of Object.entries(envVars)) {
  if (!(key in process.env)) {
    process.env[key] = value;
  }
}

const command = process.argv[2];

if (!command) {
  console.log("Usage: node scripts/dev-db.js <command>");
  console.log("");
  console.log("Commands:");
  console.log("  status   Check .env config and remote DB reachability");
  console.log("  diff     Diff local migrations (supabase/migrations/) vs remote schema");
  console.log("  push     Push local migrations to remote Supabase project");
  console.log("  pull     Pull remote schema into local migration files");
  console.log("");
  process.exit(1);
}

function run(cmd, opts = {}) {
  try {
    execSync(cmd, {
      stdio: "inherit",
      cwd: path.resolve(__dirname, ".."),
      env: { ...process.env, ...opts.env },
      encoding: "utf8",
    });
  } catch (err) {
    console.error(`Command failed: ${cmd}`);
    if (err.stdout) console.error(err.stdout.toString());
    if (err.stderr) console.error(err.stderr.toString());
    process.exit(1);
  }
}

function checkEnv() {
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
  const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || url.includes("YOUR_PROJECT_ID")) {
    console.error("❌ EXPO_PUBLIC_SUPABASE_URL is not configured in .env");
    process.exit(1);
  }
  if (!key || key.includes("YOUR_KEY")) {
    console.error("❌ EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY is not configured in .env");
    process.exit(1);
  }
  console.log(`✅ Supabase URL: ${url}`);
  console.log(`✅ Publishable key: ${key.substring(0, 20)}...`);
}

async function checkReachability() {
  const { URL } = require("url");
  const url = new URL(process.env.EXPO_PUBLIC_SUPABASE_URL);
  const restUrl = `${url.origin}/rest/v1/`;
  try {
    const res = await fetch(restUrl, {
      headers: {
        apikey: process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
        Authorization: `Bearer ${process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY}`,
      },
    });
    if (res.ok || res.status === 401) {
      console.log(`✅ Remote Supabase is reachable (HTTP ${res.status})`);
    } else {
      console.warn(`⚠️  Remote Supabase returned HTTP ${res.status}`);
    }
  } catch (err) {
    console.error(`❌ Cannot reach remote Supabase: ${err.message}`);
    process.exit(1);
  }
}

switch (command) {
  case "status": {
    console.log("Checking local database dev environment...\n");
    checkEnv();
    console.log("");
    checkReachability().catch((err) => {
      console.error(err);
      process.exit(1);
    });
    break;
  }

  case "diff": {
    console.log("Diffing local migrations against remote schema...");
    run("supabase db diff --remote --use-migra 2>&1 || true");
    break;
  }

  case "push": {
    console.log("Pushing local migrations to remote Supabase project...");
    run("supabase db push --remote 2>&1 || true");
    break;
  }

  case "pull": {
    console.log("Pulling remote schema into local migrations...");
    run("supabase db pull --remote 2>&1 || true");
    break;
  }

  default: {
    console.error(`Unknown command: ${command}`);
    process.exit(1);
  }
}
