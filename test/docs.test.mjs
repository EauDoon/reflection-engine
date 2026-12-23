import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { questions } from '../lib/packet.mjs';
import { GROUPS } from '../lib/help.mjs';
const root=fileURLToPath(new URL('../',import.meta.url));
test('bounded standalone question wording matches preserved upstream catalog',()=>{
  const text=readFileSync(resolve(root,'Reflection-Engine-Bounded.md'),'utf8');
  for(const id of [4,11,17]) assert.ok(text.includes(`${id}. ${questions()[id-1].text}`));
});
test('new onboarding links resolve locally',()=>{
  const files=['README.md','Reflection-Engine-Bounded.md','skills/reflection-engine/SKILL.md',...readdirSync(resolve(root,'docs')).filter(n=>n.endsWith('.md')).map(n=>'docs/'+n)];
  for(const file of files) {
    const path=resolve(root,file),text=readFileSync(path,'utf8');
    for(const match of text.matchAll(/\[[^\]]*\]\(([^)]+)\)/g)) {
      if(!/^(https?:|#)/.test(match[1])) assert.ok(existsSync(resolve(dirname(path),match[1])),`${file}: ${match[1]}`);
    }
  }
});

test('page links to local files resolve inside docs, so they also work when docs is published',()=>{
  for(const page of ['index.html','architecture.html']) {
    const text=readFileSync(resolve(root,'docs',page),'utf8');
    for(const [,href] of text.matchAll(/<a\b[^>]* href="([^"#:]+)"/g)) {
      assert.ok(!href.startsWith('..'),`${page}: ${href}`);
      assert.ok(existsSync(resolve(root,'docs',href)),`${page}: ${href}`);
    }
  }
});
test('every documented command is in the help list and the reverse',()=>{
  const documented=readFileSync(resolve(root,'docs/offline.md'),'utf8').split(/\r?\n/).filter(line=>/^node reflection\.mjs [a-z-]+ /.test(line)).map(line=>line.split(' ')[2]).filter(name=>name!=='help');
  assert.deepEqual([...new Set(documented)].sort(),GROUPS.flatMap(([,commands])=>Object.keys(commands)).sort());
});
