import ts from "typescript";

export function resolveEntry(
  name: string,
  subpath: string,
  phase: "import" | "require" | "types",
  files: Map<string, Buffer>,
): string {
  const root = "/node_modules/" + name + "/";
  const get = (path: string) => (path.startsWith(root) ? files.get(path.slice(root.length)) : undefined);
  const host: ts.ModuleResolutionHost = {
    fileExists: (path) => !!get(path),
    readFile: (path) => get(path)?.toString("utf8"),
    directoryExists: (path: string) => true,
    realpath: (path: string) => path,
    getCurrentDirectory: () => "/",
    getDirectories: (path: string) => [],
  };

  const compilerOptions: ts.CompilerOptions & { noDtsResolution: boolean } = {
    moduleResolution: ts.ModuleResolutionKind.NodeNext,
    allowJs: true,
    noDtsResolution: phase !== "types",
  };

  const mode = phase === "import" || phase === "types" ? ts.ModuleKind.ESNext : ts.ModuleKind.CommonJS;

  const specifier = subpath === "." ? name : `${name}/${subpath.replace(/^\.\//, "")}`;
  const containingFile = phase === "import" || phase === "types" ? "/client.mts" : "/client.cts";

  const resolved = ts.resolveModuleName(
    specifier,
    containingFile,
    compilerOptions,
    host,
    undefined,
    undefined,
    mode,
  );

  if (resolved.resolvedModule) {
    const path = resolved.resolvedModule.resolvedFileName;
    if (phase === "types" && !/\.(d\.ts|d\.mts|d\.cts)$/.test(path)) {
      return "missing";
    }
    if (!get(path) || (phase !== "types" && !/\.[mc]?js$/.test(path))) return "missing";
    return path.slice(root.length);
  }

  return "missing";
}
