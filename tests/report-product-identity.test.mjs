import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('report rankings and export read product and machine identity from relation arrays', async () => {
  const page = await readFile(new URL('../src/app/reports/page.tsx', import.meta.url), 'utf8');
  const query = await readFile(new URL('../src/lib/postgres/query.ts', import.meta.url), 'utf8');
  // The actual SQL adapter emits relation arrays, not single objects.
  assert.match(query, /coalesce\(json_agg\(row_data\), '\[\]'::json\)/);
  assert.match(page, /products\(name,image_url\)/);
  assert.match(page, /name:l\.products\?\.\[0\]\?\.name\?\?"Produto",image_url:l\.products\?\.\[0\]\?\.image_url/);
  assert.match(page, /name:s\.machines\?\.\[0\]\?\.name\?\?"Máquina"/);
  assert.match(page, /<ProductThumbnail imageUrl=\{p\.image_url\} name=\{p\.name\}/);
  assert.match(page, /tableRows\.push\(\["Produto",v\.name,v\.qty,/);
  assert.match(page, /sort\(\(a,b\)=>b\.qty-a\.qty\)/);
  assert.match(page, /sort\(\(a,b\)=>a\.qty-b\.qty\)/);
});
