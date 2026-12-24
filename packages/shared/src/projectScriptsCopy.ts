import type { ProjectScript } from "@t3tools/contracts/project";
import { mSource, msg } from "gt-i18n";
import type { M } from "gt-i18n";

/** @public */
export function projectScriptMenuLabel(
  script: ProjectScript,
  options?: { readonly running?: boolean },
  resolve: M = mSource,
): string {
  const roles = [
    ...(options?.running ? [resolve(msg({ context: "project script role" })`running`)] : []),
    ...(script.runOnWorktreeCreate
      ? [resolve(msg({ context: "project script role" })`setup`)]
      : []),
    ...(script.runOnSettle ? [resolve(msg({ context: "project script role" })`on settle`)] : []),
    ...(script.runOnWorktreeDelete
      ? [resolve(msg({ context: "project script role" })`teardown`)]
      : []),
  ];
  return roles.length === 0
    ? script.name
    : resolve(msg`${{ name: script.name }} (${{ roles: roles.join(", ") }})`);
}
