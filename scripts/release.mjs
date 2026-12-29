// One release command (maintainer only). Updates come from the public "Gaffer updates" Google Drive folder.
//   npm run release                  bump the patch, commit, push, build the DMG, upload with rclone, write version.txt
//   npm run release -- minor|major   bump that part instead
//   npm run release -- --manual      same through the build, then put the DMG and a ready version.txt in ~/Downloads
//   npm run release -- --finish      after a manual upload: write version.txt with rclone, then delete release/
//   npm run release -- --note "…"    extra sentence in the version commit
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const REMOTE = "gaffer"; // rclone remote rooted at the "Gaffer updates" folder
const ASSET = "Gaffer-macos-aarch64.dmg";
const KEY = "macos-aarch64";
const DOWNLOADS = path.join(os.homedir(), "Downloads");
const RELEASE = path.join(ROOT, "release");
const VERSION_FILES = ["package.json", "README.md", "src-tauri/tauri.conf.json", "src-tauri/Cargo.toml", "src-tauri/Cargo.lock"];

const args = process.argv.slice(2);
const finish = args.includes("--finish");
const manual = args.includes("--manual");
const note = args.includes("--note") ? args[args.indexOf("--note") + 1] ?? "" : "";
const kind = args.find((arg) => ["patch", "minor", "major"].includes(arg)) ?? "patch";
if (args.includes("--note") && !note) throw new Error("Pass the commit note after --note.");

const env = { ...process.env, PATH: `${os.homedir()}/.cargo/bin:/opt/homebrew/bin:${process.env.PATH ?? ""}` };
const rclone = ["/opt/homebrew/bin/rclone", "/usr/local/bin/rclone"].find((file) => fs.existsSync(file)) ?? "rclone";
const log = (message) => fs.writeSync(1, `${message}\n`);

function run(cmd, cmdArgs, inherit = false) {
  try {
    return execFileSync(cmd, cmdArgs, { cwd: ROOT, encoding: "utf8", env, stdio: inherit ? "inherit" : ["ignore", "pipe", "pipe"] });
  } catch (error) {
    const detail = `${error.stderr ?? ""}${error.stdout ?? ""}`.trim() || error.message;
    throw new Error(`${cmd} ${cmdArgs.join(" ")} failed\n${detail}`);
  }
}

const version = () => JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8")).version;
const built = () => path.join(RELEASE, `Gaffer_${version()}_aarch64.dmg`);

function assertClean() {
  const dirty = run("git", ["status", "--porcelain"]).split("\n").map((line) => line.trim()).filter(Boolean);
  const unexpected = dirty.filter((line) => !VERSION_FILES.some((file) => line.endsWith(file)));
  if (unexpected.length) throw new Error(`Commit or stash other changes before releasing:\n${unexpected.join("\n")}`);
}

function build(next) {
  log(`Building macOS ${next}…`);
  run("npx", ["tauri", "build", "--target", "aarch64-apple-darwin", "--bundles", "dmg"], true);
  const dmg = path.join(ROOT, "src-tauri/target/aarch64-apple-darwin/release/bundle/dmg", `Gaffer_${next}_aarch64.dmg`);
  if (!fs.existsSync(dmg)) throw new Error(`DMG was not produced: ${dmg}`);
  fs.mkdirSync(RELEASE, { recursive: true });
  fs.copyFileSync(dmg, built());
  log(`Built ${path.relative(ROOT, built())}.`);
}

// version.txt: the version, then the Drive id of each installer. Replace the DMG in place on Drive, so its id never changes.
function writeVersionTxt() {
  const listed = JSON.parse(run(rclone, ["lsjson", `${REMOTE}:`]));
  const row = listed.find((item) => item.Name === ASSET);
  if (!row?.ID) throw new Error(`${ASSET} is not on Drive. Replace the existing file; do not upload a second copy.`);
  const size = fs.statSync(built()).size;
  if (row.Size !== size) throw new Error(`${ASSET} on Drive is ${row.Size} bytes, the local build is ${size}. Replace it first.`);
  const manifest = path.join(os.tmpdir(), "gaffer-version.txt");
  fs.writeFileSync(manifest, `${version()}\n${KEY}=${row.ID}\n`);
  run(rclone, ["copyto", manifest, `${REMOTE}:version.txt`], true);
  fs.rmSync(manifest, { force: true });
  log(`version.txt now says ${version()}.`);
}

// Reuse the DMG id from the live version.txt (public, no rclone needed); the id survives an in-place replace.
async function liveDmgId() {
  const source = fs.readFileSync(path.join(ROOT, "src-tauri/src/update.rs"), "utf8");
  const fileId = /VERSION_FILE_ID: &str = "([^"]*)"/.exec(source)?.[1];
  if (!fileId) return undefined;
  try {
    const res = await fetch(`https://drive.usercontent.google.com/download?id=${fileId}&export=download&confirm=t`);
    const text = res.ok ? await res.text() : "";
    return new RegExp(`^${KEY}=([A-Za-z0-9_-]+)$`, "m").exec(text)?.[1];
  } catch {
    return undefined;
  }
}

function cleanup() {
  for (const file of [RELEASE, path.join(DOWNLOADS, ASSET), path.join(DOWNLOADS, "version.txt")]) fs.rmSync(file, { recursive: true, force: true });
  log("Removed release/ and the Downloads copies.");
}

if (finish) {
  if (!fs.existsSync(built())) throw new Error(`No ${path.relative(ROOT, built())}. Leave release/ in place until the upload is done.`);
  writeVersionTxt();
  cleanup();
} else {
  assertClean();
  run("node", ["scripts/bump-version.mjs", kind], true);
  const next = version();
  run("git", ["add", "--", ...VERSION_FILES]);
  run("git", ["commit", "-m", [`Bump to ${next}.`, note.trim()].filter(Boolean).join("\n\n")], true);
  run("git", ["push", "origin", "HEAD"], true);
  log(`Pushed ${next}.`);
  build(next);
  if (manual) {
    fs.copyFileSync(built(), path.join(DOWNLOADS, ASSET));
    const dmgId = await liveDmgId();
    fs.writeFileSync(path.join(DOWNLOADS, "version.txt"), `${next}\n${KEY}=${dmgId ?? `PASTE_THE_DRIVE_FILE_ID_OF_${ASSET}`}\n`);
    log(`In the Drive folder, replace ${ASSET} with ~/Downloads/${ASSET} (Manage versions → Upload new version, so the id stays).`);
    log(`Then replace version.txt there with ~/Downloads/version.txt the same way.${dmgId ? ` It already holds the DMG id ${dmgId}.` : ""}`);
    log("With the rclone remote set up, npm run release -- --finish does the version.txt step instead.");
  } else {
    run(rclone, ["copyto", built(), `${REMOTE}:${ASSET}`], true);
    writeVersionTxt();
    cleanup();
  }
}
