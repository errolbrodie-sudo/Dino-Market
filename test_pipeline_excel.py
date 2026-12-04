#!/usr/bin/env python3
"""
Comprehensive unit & integration tests for Excel processing in pipeline.py.
Uses an isolated in-memory mock Supabase client so production data is NEVER touched.
"""

import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import openpyxl

import pipeline


class _MockResult:
    def __init__(self, data):
        self.data = data


class _MockTableQuery:
    def __init__(self, db_rows, table_name, fail_barcodes=None):
        self.db_rows = db_rows
        self.table_name = table_name
        self.fail_barcodes = fail_barcodes or set()
        self._op = None
        self._payload = None
        self._filters = []
        self._order_col = None
        self._order_desc = False

    def select(self, *_args, **_kwargs):
        self._op = "select"
        return self

    def insert(self, payload):
        self._op = "insert"
        self._payload = dict(payload)
        return self

    def update(self, payload):
        self._op = "update"
        self._payload = dict(payload)
        return self

    def delete(self):
        self._op = "delete"
        return self

    def eq(self, col, val):
        self._filters.append((col, val))
        return self

    def order(self, col, desc=False):
        self._order_col = col
        self._order_desc = desc
        return self

    def _matches(self, row):
        return all(row.get(col) == val for col, val in self._filters)

    def execute(self):
        if self._op == "select":
            matched = [dict(r) for r in self.db_rows if self._matches(r)]
            if self._order_col:
                matched.sort(key=lambda r: r.get(self._order_col, 0), reverse=self._order_desc)
            return _MockResult(matched)

        if self._op == "insert":
            bc = str(self._payload.get("Bar Code") or "")
            if bc in self.fail_barcodes:
                raise RuntimeError(f"Simulated Supabase insert failure for {bc}")
            next_id = max((r["id"] for r in self.db_rows), default=0) + 1
            new_row = {"id": next_id, **self._payload}
            self.db_rows.append(new_row)
            return _MockResult([dict(new_row)])

        if self._op == "update":
            updated = []
            for r in self.db_rows:
                if self._matches(r):
                    if str(r.get("Bar Code") or "") in self.fail_barcodes:
                        raise RuntimeError(f"Simulated Supabase update failure for {r.get('Bar Code')}")
                    r.update(self._payload)
                    updated.append(dict(r))
            return _MockResult(updated)

        if self._op == "delete":
            kept = [r for r in self.db_rows if not self._matches(r)]
            self.db_rows[:] = kept
            return _MockResult([])

        raise RuntimeError(f"Unsupported op: {self._op}")


class _MockStorageBucket:
    def remove(self, _paths):
        return []


class _MockStorage:
    def from_(self, _bucket):
        return _MockStorageBucket()


class MockSupabaseClient:
    def __init__(self, initial_rows, fail_barcodes=None):
        self.rows = [dict(r) for r in initial_rows]
        self.fail_barcodes = set(fail_barcodes or [])
        self.storage = _MockStorage()

    def table(self, name):
        return _MockTableQuery(self.rows, name, fail_barcodes=self.fail_barcodes)


class TestExcelPipeline(unittest.TestCase):
    def setUp(self):
        self.tmp_dir = Path(tempfile.mkdtemp(prefix="dinu_excel_test_"))
        self.cfg = {
            "SUPABASE_URL": "https://example.supabase.co",
            "SUPABASE_SERVICE_ROLE_KEY": "super-secret-key-must-never-appear-in-logs",
            "SUPABASE_STORAGE_BUCKET": "Product Images",
            "SUPABASE_PRODUCTS_TABLE": "Product lists",
            "OPENAI_API_KEY": "sk-secret-key-must-never-appear-in-logs",
        }

    def test_barcode_extraction_and_validation(self):
        # Leading zeros preserved in text
        bc, err, flag = pipeline.extract_excel_barcode("025407803801")
        self.assertEqual(bc, "025407803801")
        self.assertIsNone(err)
        self.assertIsNone(flag)

        # Float with .0 suffix cleaned without scientific notation
        bc, err, flag = pipeline.extract_excel_barcode(8901725100551.0)
        self.assertEqual(bc, "8901725100551")
        self.assertIsNone(err)
        self.assertIsNone(flag)

        # Numeric cell with 11 digits (possible stripped leading zero) flagged without guessing
        bc, err, flag = pipeline.extract_excel_barcode(25407803801)
        self.assertEqual(bc, "25407803801")
        self.assertIsNone(err)
        self.assertIsNotNone(flag)

        # Stringified scientific notation
        bc, err, _ = pipeline.extract_excel_barcode("8.901725100551E+12")
        self.assertEqual(bc, "8901725100551")
        self.assertIsNone(err)

        # Spaces & hyphens stripped
        bc, err, _ = pipeline.extract_excel_barcode(" 8851-6131 01392 ")
        self.assertEqual(bc, "8851613101392")
        self.assertIsNone(err)

        # Invalid barcodes
        self.assertFalse(pipeline.validate_barcode("ABC12345")[0])
        self.assertFalse(pipeline.validate_barcode("12345")[0])
        self.assertTrue(pipeline.validate_barcode("025407803801")[0])

    def test_monetary_parsing(self):
        self.assertEqual(pipeline.parse_excel_monetary_value(19.9, "Price"), (19.9, None))
        self.assertEqual(pipeline.parse_excel_monetary_value("₪ 24.90", "Price"), (24.9, None))
        self.assertEqual(pipeline.parse_excel_monetary_value("12.50 NIS", "Cost"), (12.5, None))
        self.assertEqual(pipeline.parse_excel_monetary_value(0, "Price"), (0.0, None))
        self.assertEqual(pipeline.parse_excel_monetary_value("0.00", "Cost"), (0.0, None))
        self.assertEqual(pipeline.parse_excel_monetary_value("", "Price"), (None, None))
        self.assertEqual(pipeline.parse_excel_monetary_value(None, "Cost"), (None, None))

        # Negative & invalid rejected
        val, err = pipeline.parse_excel_monetary_value(-5.0, "Price")
        self.assertIsNone(val)
        self.assertIn("negative", err.lower())

        val, err = pipeline.parse_excel_monetary_value("not-a-number", "Cost")
        self.assertIsNone(val)
        self.assertIsNotNone(err)

    def test_missing_required_column_raises_clearly(self):
        wb = openpyxl.Workbook()
        ws = wb.active
        ws.append(["Barcode", "Price"])  # Missing Cost
        ws.append(["8901725100551", 19.90])
        xlsx_path = self.tmp_dir / "missing_cost.xlsx"
        wb.save(xlsx_path)

        with self.assertRaises(ValueError) as ctx:
            pipeline.load_rows_from_excel(xlsx_path)
        self.assertIn("Cost", str(ctx.exception))

    def test_end_to_end_excel_all_edge_cases(self):
        # Create multi-sheet workbook with columns in non-standard order + extra columns
        wb = openpyxl.Workbook()
        ws_other = wb.active
        ws_other.title = "Notes"
        ws_other.append(["Ignore this sheet"])

        ws = wb.create_sheet(title="Products Upload")
        # Non-standard column order + extra columns
        ws.append(["SKU Note", "Cost", "Barcode", "Extra Col", "Price"])
        # Row 2: New valid product with decimal Price & Cost
        ws.append(["new item", "12.50 NIS", "8901725100551", "x", "₪ 19.90"])
        # Row 3: Leading-zero barcode stored as text (new product, zero Price & Cost)
        ws.append(["leading zero + zero price", 0, "025407803801", "x", 0.00])
        # Row 4: Existing product — updates both Price & Cost, preserves Special Price / Stock
        ws.append(["existing full update", 8.75, 8851234567890.0, "x", 14.50])
        # Row 5: Existing product — missing Price (should preserve DB Price=30.00, update Cost=18.25)
        ws.append(["existing missing price", 18.25, "7290000484747", "x", None])
        # Row 6: Existing product — missing Cost (should update Price=22.00, preserve DB Cost=11.00)
        ws.append(["existing missing cost", "", "8851613101392", "x", 22.00])
        # Row 7: Identical duplicate of Row 2 (should be skipped as duplicate)
        ws.append(["identical dup", 12.50, "8901725100551", "x", 19.90])
        # Row 8 & 9: Conflicting duplicate barcode (MUST NOT overwrite DB!)
        ws.append(["conflict 1", 10.00, "5449000000996", "x", 15.00])
        ws.append(["conflict 2", 10.00, "5449000000996", "x", 17.50])
        # Row 10: Invalid barcode (letters)
        ws.append(["bad bc", 5.00, "ABC-999", "x", 9.00])
        # Row 11: Invalid negative Price
        ws.append(["neg price", 5.00, "3017620422003", "x", -3.50])
        # Row 12: Invalid non-numeric Cost
        ws.append(["bad cost", "free", "4008400404127", "x", 10.00])
        # Row 13: Empty row
        ws.append([None, None, None, None, None])
        # Row 14: Valid barcode that triggers simulated DB failure
        ws.append(["db fail", 4.00, "9999999999999", "x", 9.90])

        xlsx_path = self.tmp_dir / "test_products.xlsx"
        wb.save(xlsx_path)

        initial_db = [
            {
                "id": 10,
                "Bar Code": "8851234567890",
                "Product Name": "Old Name",
                "Price": 10.00,
                "Cost": 5.00,
                "Items in Stock": 42,
                "Items Sold": 7,
                "Special Price": 12.00,
                "Image Link": None,
            },
            {
                "id": 11,
                "Bar Code": "7290000484747",
                "Product Name": "Existing Keep Price",
                "Price": 30.00,
                "Cost": 15.00,
                "Items in Stock": 10,
                "Items Sold": 2,
                "Special Price": None,
                "Image Link": None,
            },
            {
                "id": 12,
                "Bar Code": "8851613101392",
                "Product Name": "Existing Keep Cost",
                "Price": 19.00,
                "Cost": 11.00,
                "Items in Stock": 5,
                "Items Sold": 1,
                "Special Price": None,
                "Image Link": None,
            },
            {
                "id": 13,
                "Bar Code": "5449000000996",
                "Product Name": "Conflict Protected Product",
                "Price": 8.00,
                "Cost": 4.00,
                "Items in Stock": 20,
                "Items Sold": 3,
                "Special Price": None,
                "Image Link": None,
            },
            {
                "id": 99,
                "Bar Code": "1111111111111",
                "Product Name": "Unrelated Product",
                "Price": 99.99,
                "Cost": 50.00,
                "Items in Stock": 100,
                "Items Sold": 50,
                "Special Price": None,
                "Image Link": None,
            },
        ]

        mock_sb = MockSupabaseClient(initial_db, fail_barcodes={"9999999999999"})

        def fake_enrich(barcode, _key):
            return {
                "barcode": barcode,
                "product_name": f"Product {barcode}",
                "brand": "TestBrand",
                "origin": "Israel",
                "ingredients": "Water, Sugar",
                "category": "Pantry",
                "image_url": f"https://example.com/{barcode}.jpg",
            }

        def fake_upload(sb, bucket, barcode, product_name, image_url):
            return f"https://example.supabase.co/storage/v1/object/public/Product%20Images/{barcode}_nobg.png?v=1"

        with patch.object(pipeline, "enrich_barcode_metadata", side_effect=fake_enrich), \
             patch.object(pipeline, "process_and_upload_image", side_effect=fake_upload):
            result = pipeline.run_excel_pipeline(
                sb=mock_sb,
                cfg=self.cfg,
                excel_path=xlsx_path,
                sheet_selector="Products Upload",
                log_dir=self.tmp_dir,
                rate_limit_sec=0.0,
            )

        s = result["summary"]
        self.assertEqual(s["total_excel_rows"], 13)
        self.assertEqual(s["total_barcodes_processed"], 5)
        self.assertEqual(s["new_products_added"], 2)
        self.assertEqual(s["existing_products_updated"], 3)
        self.assertEqual(s["price_and_cost_updates"], 5)
        self.assertEqual(s["invalid_barcodes"], 1)
        self.assertEqual(s["duplicate_or_conflicting_barcodes"], 3)  # 1 identical dup + 2 conflicting rows
        self.assertEqual(s["skipped_rows"], 1)
        self.assertEqual(s["failed_database_operations"], 1)
        self.assertEqual(s["other_failed_rows"], 2)  # negative price + non-numeric cost

        by_bc = {r["Bar Code"]: r for r in mock_sb.rows}
        # New product saved with exact Price, Cost & Image Link
        self.assertEqual(by_bc["8901725100551"]["Price"], 19.90)
        self.assertEqual(by_bc["8901725100551"]["Cost"], 12.50)
        self.assertIn("8901725100551_nobg.png", by_bc["8901725100551"]["Image Link"])

        # Leading-zero barcode preserved + zero Price/Cost valid
        self.assertIn("025407803801", by_bc)
        self.assertEqual(by_bc["025407803801"]["Price"], 0.0)
        self.assertEqual(by_bc["025407803801"]["Cost"], 0.0)

        # Existing product updated without duplication, unrelated columns preserved
        self.assertEqual(by_bc["8851234567890"]["id"], 10)
        self.assertEqual(by_bc["8851234567890"]["Price"], 14.50)
        self.assertEqual(by_bc["8851234567890"]["Cost"], 8.75)
        self.assertEqual(by_bc["8851234567890"]["Items in Stock"], 42)
        self.assertEqual(by_bc["8851234567890"]["Special Price"], 12.00)

        # Missing Price preserved existing DB Price=30.00 while updating Cost=18.25
        self.assertEqual(by_bc["7290000484747"]["Price"], 30.00)
        self.assertEqual(by_bc["7290000484747"]["Cost"], 18.25)

        # Missing Cost preserved existing DB Cost=11.00 while updating Price=22.00
        self.assertEqual(by_bc["8851613101392"]["Price"], 22.00)
        self.assertEqual(by_bc["8851613101392"]["Cost"], 11.00)

        # Conflicting duplicate barcode was NOT silently overwritten
        self.assertEqual(by_bc["5449000000996"]["Price"], 8.00)
        self.assertEqual(by_bc["5449000000996"]["Cost"], 4.00)

        # Unrelated product completely untouched
        self.assertEqual(by_bc["1111111111111"]["Price"], 99.99)
        self.assertEqual(by_bc["1111111111111"]["Cost"], 50.00)

        # Failed DB row was NOT inserted
        self.assertNotIn("9999999999999", by_bc)

        # Verify processing log exists, has failed_records, and leaks ZERO secrets
        log_path = Path(result["log_path"])
        self.assertTrue(log_path.is_file())
        log_text = log_path.read_text(encoding="utf-8")
        self.assertNotIn("super-secret-key", log_text)
        self.assertNotIn("sk-secret-key", log_text)
        log_json = json.loads(log_text)
        self.assertGreaterEqual(len(log_json["failed_records"]), 5)

    def test_normalize_product_name_all_examples_and_edge_cases(self):
        cases = [
            ("chocolate cream biscuits", "Chocolate Cream Biscuits"),
            ("coconut milk 400ml", "Coconut Milk 400ml"),
            ("nestlé KITKAT chocolate", "Nestlé KITKAT Chocolate"),
            ("MAGGI instant noodles", "MAGGI Instant Noodles"),
            ("royal basmati rice", "Royal Basmati Rice"),
            ("100% pure coconut oil", "100% Pure Coconut Oil"),
            ("250g roasted peanuts", "250g Roasted Peanuts"),
            ("Coca-Cola original", "Coca-Cola Original"),
            ("ABC sweet soy sauce", "ABC Sweet Soy Sauce"),
            ("organic rice with spices", "Organic Rice With Spices"),
            ("BBQ flavoured potato chips", "BBQ Flavoured Potato Chips"),
            ("MTR ready to eat curry", "MTR Ready To Eat Curry"),
            ("sweet and sour sauce", "Sweet And Sour Sauce"),
            ("NESTLÉ milk chocolate", "NESTLÉ Milk Chocolate"),
            ("instant noodles with MSG", "Instant Noodles With MSG"),
            ("PREMIUM QUALITY rice", "PREMIUM QUALITY Rice"),
            ("CHOCOLATE CREAM BISCUITS", "CHOCOLATE CREAM BISCUITS"),
            ("sugar-free biscuits", "Sugar-Free Biscuits"),
            ("McDonald’s original sauce", "McDonald’s Original Sauce"),
            ("500ml natural coconut water", "500ml Natural Coconut Water"),
            # Extra edge cases: whitespace, units, accented/Unicode, punctuation, empty/null
            ("   extra   spaces   1kg   rice  ", "Extra Spaces 1kg Rice"),
            ("mineral water 2L", "Mineral Water 2L"),
            ("coconut milk 400 ml", "Coconut Milk 400 ml"),
            ("café crème (organic)", "Café Crème (Organic)"),
            ("über-spiced READY-to-EAT mix", "Über-Spiced READY-To-EAT Mix"),
            ("ארק", "ארק"),
            ("", ""),
            ("   ", ""),
            (None, ""),
        ]
        for raw, expected in cases:
            actual = pipeline.normalize_product_name(raw)
            self.assertEqual(actual, expected, f"Failed for input: {raw!r}")
            # Verify idempotency: running a second time must not change the result
            self.assertEqual(pipeline.normalize_product_name(actual), expected, f"Not idempotent for: {raw!r}")

    def test_upsert_applies_normalize_product_name_on_insert_and_update(self):
        mock_sb = MockSupabaseClient([
            {
                "id": 50,
                "Bar Code": "8851613101392",
                "Product Name": "old name",
                "Price": 26.0,
                "Cost": 16.4,
                "Items in Stock": 12,
                "Items Sold": 3,
                "Special Price": 22.0,
                "Image Link": None,
            }
        ])

        # Update existing product
        action_upd, row_id_upd, _ = pipeline.upsert_product_in_supabase(
            sb=mock_sb,
            table="Product lists",
            bucket="Product Images",
            enriched={
                "barcode": "8851613101392",
                "product_name": "  aroy-d   coconut milk 400ml  ",
                "brand": "Aroy-D",
                "origin": "Thailand",
                "ingredients": "Coconut Milk 100%",
                "category": "Canned & Jarred Goods",
            },
            image_public_url=None,
        )
        self.assertEqual(action_upd, "updated")
        self.assertEqual(row_id_upd, 50)
        updated_row = [r for r in mock_sb.rows if r["id"] == 50][0]
        self.assertEqual(updated_row["Product Name"], "Aroy-D Coconut Milk 400ml")
        self.assertEqual(updated_row["Special Price"], 22.0)
        self.assertEqual(updated_row["Items in Stock"], 12)

        # Insert new product
        action_ins, row_id_ins, _ = pipeline.upsert_product_in_supabase(
            sb=mock_sb,
            table="Product lists",
            bucket="Product Images",
            enriched={
                "barcode": "4809011681392",
                "product_name": "MAGGI sweet and sour instant noodles with MSG",
                "brand": "MAGGI",
                "origin": "India",
                "ingredients": "Wheat flour",
                "category": "Instant Foods",
            },
            image_public_url=None,
            price=12.50,
            cost=7.25,
            from_excel=True,
        )
        self.assertEqual(action_ins, "inserted")
        inserted_row = [r for r in mock_sb.rows if r["id"] == row_id_ins][0]
        self.assertEqual(inserted_row["Product Name"], "MAGGI Sweet And Sour Instant Noodles With MSG")
        self.assertEqual(inserted_row["Price"], 12.50)
        self.assertEqual(inserted_row["Cost"], 7.25)


if __name__ == "__main__":
    unittest.main(verbosity=2)
