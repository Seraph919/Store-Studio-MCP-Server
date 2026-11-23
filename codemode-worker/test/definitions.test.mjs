import test from "node:test";
import assert from "node:assert/strict";
import { TOOL_DEFINITIONS } from "../src/definitions.js";

test("all 12 existing Python tools are published", () => {
  assert.deepEqual(Object.keys(TOOL_DEFINITIONS).sort(), [
    "list_orders", "get_order_details", "list_products", "get_product", "get_low_stock_products",
    "get_inventory_summary", "get_sales_summary", "get_best_sellers", "compare_sales",
    "get_daily_briefing", "get_store_settings", "get_shipping_settings",
  ].sort());
});
test("all tool descriptions and input schemas are present", () => {
  for (const [name, value] of Object.entries(TOOL_DEFINITIONS)) {
    assert.ok(value.description?.length >= 15, name);
    for (const [arg, schema] of Object.entries(value.args)) {
      assert.ok(["string", "integer", "boolean"].includes(schema.type), `${name}.${arg}`);
      if (schema.default !== undefined) assert.equal(typeof schema.default, schema.type === "integer" ? "number" : schema.type);
    }
  }
});
