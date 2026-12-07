import { CategoryStore } from "../data/categoryStore";

const SEP = "||";

/** Encode / decode a category + subcategory pair as a single <option> value. */
export function catKey(category: string, subcategory: string): string {
  return `${category}${SEP}${subcategory}`;
}
export function parseCatKey(key: string): { category: string; subcategory: string } {
  const [category, subcategory] = key.split(SEP);
  return { category: category || "Other", subcategory: subcategory || "Other" };
}

/**
 * Fill a <select> with every expense category and its subcategories, grouped
 * with <optgroup> ("Subscriptions" → Streaming / Software / Other subscription).
 * Keeps an unknown current value selectable so nothing is silently changed.
 */
export function fillCategorySelect(
  select: HTMLSelectElement,
  store: CategoryStore,
  current?: { category: string; subcategory: string },
): void {
  select.empty();
  let found = false;
  const cur = current ? catKey(current.category, current.subcategory) : "";
  for (const [category, subs] of Object.entries(store.expense)) {
    const group = select.createEl("optgroup");
    group.label = category;
    const list = subs.length > 0 ? subs : [category];
    for (const sub of list) {
      const opt = group.createEl("option", { text: sub, value: catKey(category, sub) });
      if (opt.value === cur) { opt.selected = true; found = true; }
    }
  }
  if (current && !found) {
    const opt = select.createEl("option", { text: `${current.category} · ${current.subcategory}`, value: cur });
    opt.selected = true;
  }
}
