import concepts from "../public/data/concepts.js";
import scriptures from "../public/data/scriptures.js";
import figures from "../public/data/figures.js";

const groups = { concepts, scriptures, figures };
const allEntries = Object.values(groups).flat();
const allIds = new Set(allEntries.map((entry) => entry.id));
let failures = 0;

function fail(message) {
  failures += 1;
  console.error(message);
}

for (const [groupName, entries] of Object.entries(groups)) {
  const ids = entries.map((entry) => entry.id);
  const duplicateIds = [...new Set(ids.filter((id, index) => ids.indexOf(id) !== index))];
  if (duplicateIds.length) {
    fail(`${groupName}: duplicate ids: ${duplicateIds.join(", ")}`);
  }

  for (const entry of entries) {
    if (!entry.id || !entry.name || !entry.summary) {
      fail(`${groupName}: missing required fields on ${entry.id || entry.name || "unknown entry"}`);
    }
    if (/\s/u.test(entry.id || "")) {
      fail(`${groupName}: id contains whitespace: ${entry.id}`);
    }
    for (const ref of entry.related || []) {
      if (!allIds.has(ref)) {
        fail(`${groupName}: bad related reference ${entry.id} -> ${ref}`);
      }
    }
  }
}

console.log(`concepts: ${concepts.length}`);
console.log(`scriptures: ${scriptures.length}`);
console.log(`figures: ${figures.length}`);

if (failures) {
  process.exitCode = 1;
}
