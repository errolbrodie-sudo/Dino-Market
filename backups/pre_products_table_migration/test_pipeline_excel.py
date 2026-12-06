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

        def fake_upload(sb, bucket, barcode, product_name, image_url, bg_meta_out=None):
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

    def test_format_volume_weight_all_types_and_rules(self):
        cases = [
            # All 12 specification examples
            ("250g", "250 g"),
            ("Net Weight: 500 grams", "500 g"),
            ("1.00 KG", "1 kg"),
            ("400ML", "400 ml"),
            ("1.5 Litres", "1.5 L"),
            ("Net Contents: 750ml", "750 ml"),
            ("6 bottles of 330ml each", "6 x 330 ml"),
            ("Pack of 12 sachets, 25g each", "12 x 25 g"),
            ("60 Capsules", "60 capsules"),
            ("20 Tea Bags", "20 tea bags"),
            ("30 Tablets", "30 tablets"),
            ("2 packs of 500 grams", "2 x 500 g"),
            # Additional supported measurement types & decimals
            ("500mg", "500 mg"),
            ("1.50 L", "1.5 L"),
            ("12 oz", "12 oz"),
            ("16 fl oz", "16 fl oz"),
            ("2 lb", "2 lb"),
            ("20 pcs", "20 pcs"),
            ("10 sachets", "10 sachets"),
            ("6 x 60 g", "6 x 60 g"),
            ("60 g x 6 packs", "6 x 60 g"),
            ("33 cl", "330 ml"),
            # Metric preferred when both metric and imperial appear
            ("33.8 fl oz (1000 mL)", "1000 ml"),
            ("12 oz / 340 g", "340 g"),
            # Gross/shipping weight ignored; net weight preferred over drained weight
            ("Gross Weight: 650g; Net Weight: 500g", "500 g"),
            ("Net Weight: 400g; Drained Weight: 240g", "400 g"),
            ("Shipping Weight: 1.2 kg", None),
            # Missing / placeholder / zero values return None
            (None, None),
            ("", None),
            ("Unknown", None),
            ("N/A", None),
            ("Not Available", None),
            ("0 g", None),
        ]
        for raw, expected in cases:
            self.assertEqual(pipeline.format_volume_weight(raw), expected, f"Failed for input: {raw!r}")

    def test_snippet_extraction_matches_exact_barcode_variation(self):
        snippets = [
            {"title": "Aroy-D Coconut Milk 250ml - Barcode 8851613101378", "body": "Small pack"},
            {"title": "Aroy-D Coconut Milk 1000ml - Barcode 8851613101392", "body": "1 L carton"},
        ]
        self.assertEqual(
            pipeline.extract_volume_weight_from_snippets("8851613101378", snippets),
            "250 ml",
        )
        self.assertEqual(
            pipeline.extract_volume_weight_from_snippets("8851613101392", snippets),
            "1000 ml",
        )
        # Unmatched barcode returns None (never guesses another variation)
        self.assertIsNone(
            pipeline.extract_volume_weight_from_snippets("9999999999999", snippets, product_name="Unrelated Item")
        )

    def test_upsert_volume_weight_insert_update_and_preservation(self):
        mock_sb = MockSupabaseClient([
            {
                "id": 60,
                "Bar Code": "8851613101392",
                "Product Name": "Coconut Milk",
                "Volume-Weight": None,
                "Price": 26.0,
                "Cost": 16.4,
                "Items in Stock": 5,
                "Items Sold": 1,
                "Special Price": None,
                "Image Link": None,
            },
            {
                "id": 61,
                "Bar Code": "8851613101378",
                "Product Name": "Coconut Milk",
                "Volume-Weight": "250 ml",
                "Price": 11.0,
                "Cost": 7.32,
                "Items in Stock": 8,
                "Items Sold": 2,
                "Special Price": None,
                "Image Link": None,
            },
        ])

        # 1. Existing product with empty Volume-Weight -> populated ('added')
        action, _, details = pipeline.upsert_product_in_supabase(
            sb=mock_sb,
            table="Product lists",
            bucket="Product Images",
            enriched={
                "barcode": "8851613101392",
                "product_name": "Coconut Milk",
                "brand": "Aroy-D",
                "origin": "Vietnam",
                "ingredients": "Coconut Milk 100%",
                "category": "Canned & Jarred Goods",
                "volume_weight": "1000 ml",
            },
            image_public_url=None,
        )
        self.assertEqual(action, "updated")
        self.assertEqual(details["volume_weight_action"], "added")
        self.assertEqual([r for r in mock_sb.rows if r["id"] == 60][0]["Volume-Weight"], "1000 ml")

        # 2. Existing product with populated Volume-Weight + unverified None -> preserved!
        action, _, details = pipeline.upsert_product_in_supabase(
            sb=mock_sb,
            table="Product lists",
            bucket="Product Images",
            enriched={
                "barcode": "8851613101378",
                "product_name": "Coconut Milk",
                "brand": "Aroy-D",
                "origin": "Thailand",
                "ingredients": "Coconut Milk",
                "category": "Canned & Jarred Goods",
                "volume_weight": None,
            },
            image_public_url=None,
        )
        self.assertEqual(action, "updated")
        self.assertEqual(details["volume_weight_action"], "unverified")
        self.assertEqual([r for r in mock_sb.rows if r["id"] == 61][0]["Volume-Weight"], "250 ml")

        # 3. Existing product with populated Volume-Weight + verified replacement -> updated!
        action, _, details = pipeline.upsert_product_in_supabase(
            sb=mock_sb,
            table="Product lists",
            bucket="Product Images",
            enriched={
                "barcode": "8851613101378",
                "product_name": "Coconut Milk",
                "brand": "Aroy-D",
                "origin": "Thailand",
                "ingredients": "Coconut Milk",
                "category": "Canned & Jarred Goods",
                "volume_weight": "250ml",
            },
            image_public_url=None,
        )
        self.assertEqual(details["volume_weight_action"], "updated")
        self.assertEqual([r for r in mock_sb.rows if r["id"] == 61][0]["Volume-Weight"], "250 ml")

        # 4. New product with verified Volume-Weight -> saved on insert
        action, new_id, details = pipeline.upsert_product_in_supabase(
            sb=mock_sb,
            table="Product lists",
            bucket="Product Images",
            enriched={
                "barcode": "8904004400731",
                "product_name": "Aloo Bhujia Sev",
                "brand": "Haldiram's",
                "origin": "India",
                "ingredients": "Potato",
                "category": "Snacks",
                "volume_weight": "200g",
            },
            image_public_url=None,
        )
        self.assertEqual(action, "inserted")
        self.assertEqual(details["volume_weight_action"], "added")
        self.assertEqual([r for r in mock_sb.rows if r["id"] == new_id][0]["Volume-Weight"], "200 g")

        # 5. New product with unverified Volume-Weight -> saved as NULL (None), not '0' or 'Unknown'
        action, null_id, details = pipeline.upsert_product_in_supabase(
            sb=mock_sb,
            table="Product lists",
            bucket="Product Images",
            enriched={
                "barcode": "7290000484747",
                "product_name": "Arak",
                "brand": "Elite",
                "origin": "Israel",
                "ingredients": "",
                "category": "Drinks",
                "volume_weight": None,
            },
            image_public_url=None,
        )
        self.assertEqual(action, "inserted")
        self.assertEqual(details["volume_weight_action"], "unverified")
        self.assertIsNone([r for r in mock_sb.rows if r["id"] == null_id][0]["Volume-Weight"])

    def test_green_and_yellow_packaging_protection_all_10_scenarios(self):
        import numpy as np
        from PIL import Image

        def _make_studio_pkg(pkg_rgb, bg_rgb=(252, 252, 252), size=(120, 120)):
            arr = np.zeros((size[1], size[0], 4), dtype=np.uint8)
            arr[:, :, :3] = bg_rgb
            arr[:, :, 3] = 255
            arr[24:96, 24:96, :3] = pkg_rgb
            return arr

        # 1. Green packaging
        green_img = Image.fromarray(_make_studio_pkg((34, 177, 76)), "RGBA")
        out, meta = pipeline.remove_background_with_metadata(green_img)
        out_arr = np.asarray(out)
        self.assertTrue(meta["green_detected"])
        self.assertFalse(meta["yellow_detected"])
        self.assertEqual(out_arr[0, 0, 3], 0)
        self.assertEqual(tuple(out_arr[60, 60]), (34, 177, 76, 255))

        # 2. Bright yellow packaging
        bright_y = Image.fromarray(_make_studio_pkg((255, 230, 0)), "RGBA")
        out, meta = pipeline.remove_background_with_metadata(bright_y)
        out_arr = np.asarray(out)
        self.assertTrue(meta["yellow_detected"])
        self.assertFalse(meta["green_detected"])
        self.assertEqual(out_arr[0, 0, 3], 0)
        self.assertEqual(tuple(out_arr[60, 60]), (255, 230, 0, 255))

        # 3. Pale yellow packaging
        pale_y = Image.fromarray(_make_studio_pkg((252, 246, 198)), "RGBA")
        out, meta = pipeline.remove_background_with_metadata(pale_y)
        out_arr = np.asarray(out)
        self.assertTrue(meta["yellow_detected"])
        self.assertEqual(out_arr[0, 0, 3], 0)
        self.assertEqual(tuple(out_arr[60, 60]), (252, 246, 198, 255))

        # 4. Dark yellow packaging
        dark_y = Image.fromarray(_make_studio_pkg((170, 145, 20)), "RGBA")
        out, meta = pipeline.remove_background_with_metadata(dark_y)
        out_arr = np.asarray(out)
        self.assertTrue(meta["yellow_detected"])
        self.assertEqual(out_arr[0, 0, 3], 0)
        self.assertEqual(tuple(out_arr[60, 60]), (170, 145, 20, 255))

        # 5. Mustard yellow packaging
        mustard_y = Image.fromarray(_make_studio_pkg((205, 165, 35)), "RGBA")
        out, meta = pipeline.remove_background_with_metadata(mustard_y)
        out_arr = np.asarray(out)
        self.assertTrue(meta["yellow_detected"])
        self.assertEqual(out_arr[0, 0, 3], 0)
        self.assertEqual(tuple(out_arr[60, 60]), (205, 165, 35, 255))

        # 6. Combined green and yellow packaging
        combo_arr = _make_studio_pkg((34, 177, 76))
        combo_arr[24:96, 60:96, :3] = (250, 210, 20)
        out, meta = pipeline.remove_background_with_metadata(Image.fromarray(combo_arr, "RGBA"))
        out_arr = np.asarray(out)
        self.assertTrue(meta["green_detected"])
        self.assertTrue(meta["yellow_detected"])
        self.assertTrue(meta["both_detected"])
        self.assertEqual(out_arr[0, 0, 3], 0)
        self.assertEqual(tuple(out_arr[60, 40]), (34, 177, 76, 255))
        self.assertEqual(tuple(out_arr[60, 78]), (250, 210, 20, 255))

        # 7. Yellow packaging with white text inside
        text_arr = _make_studio_pkg((245, 205, 15))
        text_arr[50:70, 40:80, :3] = (255, 255, 255)
        out, meta = pipeline.remove_background_with_metadata(Image.fromarray(text_arr, "RGBA"))
        out_arr = np.asarray(out)
        self.assertTrue(meta["yellow_detected"])
        self.assertEqual(out_arr[0, 0, 3], 0)
        self.assertEqual(tuple(out_arr[60, 60]), (255, 255, 255, 255))

        # 8. Yellow packaging with genuine transparent cutout window
        trans_arr = _make_studio_pkg((245, 205, 15))
        trans_arr[50:70, 50:70, :] = (0, 0, 0, 0)
        out, meta = pipeline.remove_background_with_metadata(Image.fromarray(trans_arr, "RGBA"))
        out_arr = np.asarray(out)
        self.assertTrue(meta["yellow_detected"])
        self.assertEqual(out_arr[60, 60, 3], 0)  # genuine transparent window preserved
        self.assertEqual(tuple(out_arr[35, 35]), (245, 205, 15, 255))  # yellow frame intact

        # 9. Yellow packaging against a yellow background (distinguished via border flag & grabCut fallback)
        y_on_y_arr = _make_studio_pkg((200, 145, 10), bg_rgb=(250, 235, 120))
        y_on_y_img = Image.fromarray(y_on_y_arr, "RGBA")
        color_info = pipeline.detect_protected_packaging_colors(y_on_y_arr[:, :, :3])
        self.assertTrue(color_info["yellow_detected"])
        self.assertTrue(color_info["yellow_bg_detected"])
        # Verify reinforcement does NOT absorb yellow background pixels touching the border
        fake_fg = np.zeros((120, 120), dtype=bool)
        fake_fg[30:90, 30:90] = True
        reinforced = pipeline._reinforce_protected_color_mask(fake_fg, color_info)
        self.assertFalse(bool(reinforced[0, 0]))
        self.assertTrue(bool(reinforced[60, 60]))

        # 10. Non-yellow and non-green packaging (e.g. blue bag on white studio background)
        blue_img = Image.fromarray(_make_studio_pkg((30, 90, 210)), "RGBA")
        out, meta = pipeline.remove_background_with_metadata(blue_img)
        out_arr = np.asarray(out)
        self.assertFalse(meta["green_detected"])
        self.assertFalse(meta["yellow_detected"])
        self.assertFalse(meta["both_detected"])
        self.assertEqual(out_arr[0, 0, 3], 0)
        self.assertEqual(tuple(out_arr[60, 60]), (30, 90, 210, 255))


if __name__ == "__main__":
    unittest.main(verbosity=2)
