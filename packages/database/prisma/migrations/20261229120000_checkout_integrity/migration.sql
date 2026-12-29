-- Checkout integrity: the database refuses what the application should never do.
--
-- The application already works out every price itself and locks stock before
-- selling it. These are the same rules held a second time, in the database, so
-- that a future bug (or a hand-typed query) cannot quietly break them.

-- ---------------------------------------------------------------------------
-- Price: an order's subtotal is the sum of its lines.
--
-- `orders_total_is_sum_of_parts` already ties the total to its parts and
-- `order_items_line_total_is_product` ties each line to price x quantity. What
-- was missing is the link between the two, so an order could claim a smaller
-- subtotal than the goods on it. Checked when the transaction commits, because
-- the lines are written after the order row.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION assert_order_subtotal_matches_items()
RETURNS TRIGGER AS $$
DECLARE
  items_total BIGINT;
  item_count  INTEGER;
BEGIN
  SELECT COALESCE(SUM("line_total_paise"), 0), COUNT(*)
    INTO items_total, item_count
    FROM "order_items"
   WHERE "order_id" = NEW."id";

  IF item_count = 0 OR items_total <> NEW."subtotal_paise" THEN
    RAISE EXCEPTION
      'Order % has a subtotal of % but its lines add up to % (% lines)',
      NEW."order_number", NEW."subtotal_paise", items_total, item_count
      USING ERRCODE = 'check_violation';
  END IF;

  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE CONSTRAINT TRIGGER "orders_subtotal_matches_items"
  AFTER INSERT ON "orders"
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION assert_order_subtotal_matches_items();

-- ---------------------------------------------------------------------------
-- Price: a payment is for exactly what the order costs.
--
-- The amount sent to the gateway is read from the order, and an order's total
-- never changes once it is placed. A payment row for any other figure is a bug
-- or an attack, and either way must not exist.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION assert_payment_matches_order()
RETURNS TRIGGER AS $$
DECLARE
  order_total    INTEGER;
  order_currency VARCHAR(3);
BEGIN
  SELECT "total_paise", "currency"
    INTO order_total, order_currency
    FROM "orders"
   WHERE "id" = NEW."order_id";

  IF NEW."amount_paise" <> order_total OR NEW."currency" <> order_currency THEN
    RAISE EXCEPTION
      'A payment of % % does not match its order (% %)',
      NEW."amount_paise", NEW."currency", order_total, order_currency
      USING ERRCODE = 'check_violation';
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "payments_match_order"
  BEFORE INSERT ON "payments"
  FOR EACH ROW EXECUTE FUNCTION assert_payment_matches_order();

-- ---------------------------------------------------------------------------
-- Double charge: only one gateway order may be open for an order at a time.
--
-- Two live gateway orders for one order means either of them can be paid, and
-- both could be. The application serialises the step that creates them; this is
-- the backstop if it ever does not.
-- ---------------------------------------------------------------------------
CREATE UNIQUE INDEX "payments_one_open_per_order"
  ON "payments" ("order_id")
  WHERE "status" = 'CREATED';
