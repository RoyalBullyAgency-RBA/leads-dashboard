import fs from "node:fs"
import {execFileSync} from "node:child_process"
for (const group of ["directory","leads","more","more2","extra"]) {
 execFileSync(process.execPath,["run.mjs",fs.readFileSync(group+".js","utf8")],{stdio:"inherit"})
}
await import("./proof.mjs")
