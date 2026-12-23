// The prompt files stay the single source. scripts/build.mjs embeds the same text
// where there is no file system, such as the Studio page.
import { readFileSync } from 'node:fs';
const read = path => readFileSync(new URL(path, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
export const upstreamPrompt = () => read('../Reflection-Engine-v1.3.md');
export const boundedPrompt = () => read('../Reflection-Engine-Bounded.md');
export const reportContract = () => read('../docs/report-contract.md');
