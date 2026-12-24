require("../loadStudy.cjs");
const test=require("node:test"),assert=require("node:assert/strict");
const preferences=require("../../src/lib/featurePreferences.ts");
test("navigation preferences preserve old custom/recent order by collapsing legacy tools and dropping retired features without changing sidebar order", () => {
  const previous = { window: global.window, localStorage: global.localStorage };
  const values = new Map(),
    events = [];
  global.localStorage = {
    getItem: (k) => values.get(k) ?? null,
    setItem: (k, v) => values.set(k, v),
  };
  global.window = {
    localStorage: global.localStorage,
    dispatchEvent: (event) => events.push(event.type),
  };
  try {
    values.set(
      "nexus-custom-feature-order",
      JSON.stringify(["web", "counter", "notes", "draw", "study"]),
    );
    const order = preferences.getStoredCustomFeatureOrder();
    assert.deepEqual(order, ["tools", "study", "health", "finance", "quicknotes", "screenshots", "credentials"]);
    assert.equal(order.filter((id) => id === "tools").length, 1);
    for(const id of ["screenshots","credentials"])assert.equal(order.filter(x=>x===id).length,1);
    values.set(
      "nexus-recent-features",
      JSON.stringify(["draw", "notes", "study", "counter"]),
    );
    assert.deepEqual(preferences.getStoredRecentFeatureIds(), [
      "tools",
      "study",
    ]);
    preferences.recordFeatureUsage("counter");
    assert.deepEqual(preferences.getStoredRecentFeatureIds(), [
      "tools",
      "study",
    ]);
    assert.deepEqual(preferences.getHiddenFeatures(), []);
    preferences.setHiddenFeatures(["web", "tools", "study"]);
    assert.deepEqual(preferences.getHiddenFeatures(), ["tools", "study"]);
    assert.deepEqual(preferences.getStoredCustomFeatureOrder(), order);
    assert.ok(!preferences.DEFAULT_FEATURE_ITEMS.some((f) => ["web", "notes", "documents", "presentations", "score"].includes(f.id)));
    assert.ok(
      !preferences.DEFAULT_FEATURE_ITEMS.some(
        (f) => f.id === "counter" || f.id === "draw",
      ),
    );
    preferences.setHiddenFeatures([]);
    assert.deepEqual(preferences.getHiddenFeatures(), []);
    assert.ok(events.includes("nexus-feature-order-changed"));
    values.set("nexus-hidden-features", "broken");
    assert.deepEqual(preferences.getHiddenFeatures(), []);
  } finally {
    global.window = previous.window;
    global.localStorage = previous.localStorage;
  }
});
