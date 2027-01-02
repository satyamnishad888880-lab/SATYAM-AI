import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

 test("Settings declares every hub destination and matching page branch", async () => {
  const source = await readFile(new URL("../src/components/Settings.jsx", import.meta.url), "utf8");
  const ids = ["appearance","haptics","language","advanced","key","customize","skills","mood","voices","data","clear","privacy","terms","version","update"];
  for (const id of ids) {
    assert.match(source, new RegExp('\\["' + id + '",'));
    assert.ok(source.includes('page==="' + id + '"'), "Missing Settings page: " + id);
  }
  assert.match(source, /useMemo/);
});
