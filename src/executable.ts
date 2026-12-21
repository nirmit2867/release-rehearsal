import { existsSync } from "node:fs";
import { isAbsolute, join } from "node:path";

export function executable(name: "git" | "gh") {
  const setting = name === "git" ? "REHEARSAL_GIT_PATH" : "REHEARSAL_GH_PATH";
  const override = process.env[setting];
  if (override) {
    if (isAbsolute(override) && existsSync(override)) return override;
    throw new Error(setting + " must name an installed executable using an absolute path");
  }
  const windowsPath = name === "git"
    ? "C:/Program Files/Git/cmd/git.exe"
    : "C:/Program Files/GitHub CLI/gh.exe";
  const candidates = process.platform === "win32" ? [windowsPath] :
    ["/usr/bin", "/usr/local/bin", "/opt/homebrew/bin"].map(dir => join(dir, name));
  const path = candidates.find(candidate => existsSync(candidate));
  if (!path) throw new Error("Install " + name + " or set " + setting);
  return path;
}
