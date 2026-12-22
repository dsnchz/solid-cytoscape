/**
 * Writes the examples of the documentation to e2e/examples, a module each, so that they are
 * type-checked with everything else and run in a browser by the e2e tests. An example is a `tsx`
 * block of README.md or llms.txt that exports a component named `...Example`.
 */
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";

const OUT = "e2e/examples";
const names: string[] = [];

await rm(OUT, { recursive: true, force: true });
await mkdir(OUT, { recursive: true });
for (const file of ["README.md", "llms.txt"]) {
  for (const [, code] of (await readFile(file, "utf8")).matchAll(/^```tsx\n(.*?)^```$/gms)) {
    const name = /^export const (\w+Example)\b/m.exec(code!)?.[1];
    if (!name) continue;
    if (names.includes(name)) throw new Error(`Two examples are named ${name}`);
    names.push(name);
    await writeFile(`${OUT}/${name}.tsx`, code!);
  }
}
if (names.length === 0) throw new Error("The documentation has no examples");
await writeFile(
  `${OUT}/index.ts`,
  names.map((name) => `export { ${name} } from "./${name}";\n`).join(""),
);
console.log(`${names.length} examples: ${names.join(", ")}`);
