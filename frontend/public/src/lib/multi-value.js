// Google Sheets multi-select dropdowns are returned as a single delimited value.
// Keep the parsing in one place so badges and filters agree on each selection.
export function splitDropdownValues(value) {
  const rawValues = Array.isArray(value) ? value : [value];
  const seen = new Set();

  return rawValues.flatMap(rawValue => String(rawValue ?? '').split(/(?:\r?\n|,|，)/))
    .map(item => item.trim())
    .filter(item => {
      if (!item || seen.has(item)) return false;
      seen.add(item);
      return true;
    });
}

export function dropdownValueIncludes(value, selectedValue) {
  const selected = String(selectedValue ?? '').trim();
  return !selected || splitDropdownValues(value).includes(selected);
}

