'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = name => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');

test('HTML views reference real external modules and contain no embedded logic/styles', () => {
  for (const file of ['index.html', 'forgot-password.html', 'reset-password.html']) {
    const html=read(file);
    assert(!/<style\b|\sstyle\s*=|\son(?:click|change|submit|load)\s*=/i.test(html), file);
    for(const [,attrs,body] of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
      assert(/\bsrc=/.test(attrs) && !body.trim(),file);
    }
    for(const [,asset] of html.matchAll(/(?:src|href)="\.\/([^"#?]+)(?:\?[^"#]*)?"/g)) assert(read(asset).length>0,asset);
  }
  const html=read('index.html');
  assert(html.indexOf('attendance-files.js')<html.indexOf('attendance.js'));
  const ids=[...html.matchAll(/\sid="([^"]+)"/g)].map(m=>m[1]);
  assert.equal(new Set(ids).size,ids.length,'IDs únicos para etiquetas y botones');
});

test('offline cache includes all local dashboard assets, never recovery pages or CDN', () => {
 const html=read('index.html');
 const context={URL, self:{location:{href:'https://example.invalid/Nufri-/service-worker.js'},addEventListener(){}}};
 vm.createContext(context);
 const files=vm.runInContext(read('service-worker.js')+'\n[...files]',context);
 assert(files.includes('index.html'));
 assert.equal(new Set(files).size,files.length);
 for(const [,asset] of html.matchAll(/<(?:script|link)\b[^>]*?\b(?:src|href)="\.\/([^"]+)"/g)){
  assert(files.includes(asset),'Falta en la caché: '+asset);
 }
 assert(files.every(f=>!/^https?:|recovery-|password\.html/.test(f)));
});

test('browser SDK is pinned with integrity and recovery pages decline referrers', () => {
  for (const file of ['index.html','forgot-password.html','reset-password.html']) {
    const html=read(file);
    assert.match(html, /@supabase\/supabase-js@2\.120\.0\/dist\/umd\/supabase\.js" integrity="sha384-[A-Za-z0-9+/]{64}" crossorigin="anonymous"/, file);
    assert.match(html, /name="referrer" content="no-referrer"/,file);
    assert.match(html, /Content-Security-Policy.+object-src 'none'.+script-src 'self'/,file);
    assert(!html.includes("'unsafe-inline'") && !html.includes("'unsafe-eval'"),file);
  }
  assert.match(read('attendance-files.js'), /script\.integrity='sha384-[A-Za-z0-9+/]{64}'/);
});
