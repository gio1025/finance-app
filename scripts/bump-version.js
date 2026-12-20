const fs = require("node:fs");
const path = require("node:path");

const bumpType = process.argv[2];
if (!["patch", "minor", "major"].includes(bumpType)) {
  throw new Error("Choose a version bump type: patch, minor, or major.");
}

const root = path.resolve(__dirname, "..");
const files = {
  app: path.join(root, "app.json"),
  package: path.join(root, "package.json"),
  lock: path.join(root, "package-lock.json"),
};
const app = readJson(files.app);
const packageJson = readJson(files.package);
const lock = readJson(files.lock);
const currentVersions = [
  app.expo.version,
  packageJson.version,
  lock.version,
  lock.packages[""].version,
];

if (new Set(currentVersions).size !== 1) {
  throw new Error(`App, package, and lockfile versions must match: ${currentVersions.join(", ")}`);
}

const current = /^(\d+)\.(\d+)\.(\d+)$/.exec(currentVersions[0]);
if (!current) {
  throw new Error(`Expected a stable major.minor.patch version, got "${currentVersions[0]}".`);
}

let [major, minor, patch] = current.slice(1).map(Number);
if (bumpType === "major") {
  major += 1;
  minor = 0;
  patch = 0;
} else if (bumpType === "minor") {
  minor += 1;
  patch = 0;
} else {
  patch += 1;
}

const nextVersion = `${major}.${minor}.${patch}`;
app.expo.version = nextVersion;
packageJson.version = nextVersion;
lock.version = nextVersion;
lock.packages[""].version = nextVersion;

if (!process.argv.includes("--dry-run")) {
  writeJson(files.app, app);
  writeJson(files.package, packageJson);
  writeJson(files.lock, lock);
}

console.log(`${bumpType}: ${currentVersions[0]} -> ${nextVersion}`);

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

function writeJson(file, value) {
  fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
}
