/**
 * The public interface of the existing read-only Python MCP server.
 * Keep these parameters synchronized with ecommerce_mcp/tools/*.py.
 * The contract test checks function names, parameters, and defaults.
 */
export const TOOL_DEFINITIONS = Object.freeze({
  list_orders: {
    description: "List seller orders by status, excluding customer contact details.",
    args: { status: { type: "string", default: "" }, limit: { type: "integer", min: 1, max: 100, default: 30 } },
  },
  get_order_details: {
    description: "Get a specific seller order including PRIVATE customer contact and shipping data. Use only for an authorized fulfillment task; do not return unnecessary personal information.",
    args: { seller_order_id: { type: "integer" } },
  },
  list_products: {
    description: "Search seller products by name with an optional listed-only filter.",
    args: {
      search: { type: "string", default: "" },
      listed_only: { type: "boolean", default: false },
      limit: { type: "integer", min: 1, max: 100, default: 50 },
    },
  },
  get_product: {
    description: "Get one product by ID including price, stock, listing status, and description.",
    args: { product_id: { type: "integer" } },
  },
  get_low_stock_products: {
    description: "List seller products with stock at or below threshold.",
    args: { threshold: { type: "integer", min: 0, default: 3 }, limit: { type: "integer", min: 1, max: 100, default: 50 } },
  },
  get_inventory_summary: {
    description: "Summarize stock units and counts of low/out-of-stock products.",
    args: { threshold: { type: "integer", min: 0, default: 3 } },
  },
  get_sales_summary: {
    description: "Get UTC seller order-revenue metrics (not necessarily paid revenue) and order counts.",
    args: {},
  },
  get_best_sellers: {
    description: "Rank products by units sold during a rolling UTC period, excluding cancelled orders.",
    args: { days: { type: "integer", min: 1, max: 365, default: 30 }, limit: { type: "integer", min: 1, max: 30, default: 10 } },
  },
  compare_sales: {
    description: "Compare order subtotals in two successive UTC periods (not verified payments).",
    args: { days: { type: "integer", min: 1, max: 180, default: 7 } },
  },
  get_daily_briefing: {
    description: "Get an overview of today's UTC orders, revenue, pending work, and stock alerts.",
    args: {},
  },
  get_store_settings: {
    description: "Read store identity, public contact details, and homepage text.",
    args: {},
  },
  get_shipping_settings: {
    description: "Read shipping mode, fees, and free-shipping threshold (currency is not specified).",
    args: {},
  },
});
