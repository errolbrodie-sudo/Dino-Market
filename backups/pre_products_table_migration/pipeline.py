#!/usr/bin/env python3
"""
DINU MARKET: Food Barcode Enrichment, Background Removal & Supabase Pipeline
---------------------------------------------------------------------------
Enriches food barcodes from Open Food Facts v2 (+ DuckDuckGo fallback),
normalizes & maps categories via OpenAI gpt-4o-mini (optional), removes
product image backgrounds locally with rembg, uploads transparent PNGs to
Supabase Storage ("Product Images"), and inserts/updates rows in Supabase
("Product lists") without overwriting existing pricing/inventory columns.

Usage:
  python pipeline.py products.xlsx
  python pipeline.py products.xls --sheet "Sheet1"
  python pipeline.py 3017620422003 5449000000996
  python pipeline.py barcodes.json
  python pipeline.py   (interactive prompt: barcode(s) or Excel/JSON file path)
"""

import datetime
import io
import json
import os
import re
import sys
import time
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple
from urllib.parse import quote, unquote, urlparse

import requests
from dotenv import load_dotenv
from PIL import Image
from supabase import Client, create_client

try:
    from openai import OpenAI
except ImportError:
    OpenAI = None  # type: ignore

try:
    from duckduckgo_search import DDGS
except ImportError:
    DDGS = None  # type: ignore


# ---------------------------------------------------------------------------
# Configuration & Constants
# ---------------------------------------------------------------------------
ALLOWED_CATEGORIES = [
    "Sweets",
    "Snacks",
    "Pantry",
    "Drinks",
    "Canned & Jarred Goods",
    "Sauce & Seasoning",
    "Instant Foods",
]
DEFAULT_CATEGORY = "Pantry"

_REMBG_SESSION = None


def infer_category_from_keywords(product_name: str, categories_raw: str = "", ingredients: str = "") -> str:
    """Deterministic fallback category mapper when OpenAI is unavailable or out of credits."""
    blob = f"{categories_raw} {product_name} {ingredients}".lower()
    if re.search(r"\b(cookie|cookies|biscuit|biscuits|chocolate|candy|candies|sweet|sweets|cake|wafer|halwa|laddu|barfi|gulab|jamun|mithai|dessert|toffee|caramel|jelly|mochi|soan papdi|chikki)\b", blob):
        return "Sweets"
    if re.search(r"\b(bhujia|sev|namkeen|mixture|chips|crisp|crisps|cracker|crackers|snack|snacks|papad|papadam|poppadom|murukku|chakli|khakhra|peanuts|cashew|chana|puff|puffs|cornick|chicharon|bhel|farsan)\b", blob):
        return "Snacks"
    if re.search(r"\b(drink|drinks|beverage|juice|tea|coffee|soda|cola|water|milk drink|energy drink|beer|vodka|wine|syrup|squash|lassi|coconut water|nectar|chai)\b", blob):
        return "Drinks"
    if re.search(r"\b(sauce|soy sauce|fish sauce|oyster sauce|chili sauce|chilli sauce|ketchup|vinegar|seasoning|masala|spice|spices|curry paste|paste|chutney|pickle|achar|achaar|marinade|dip|sriracha|sambal|garam|turmeric|cumin|coriander|cardamom)\b", blob):
        return "Sauce & Seasoning"
    if re.search(r"\b(canned|can|jar|jarred|tinned|sardines|tuna|mackerel|coconut milk|coconut cream|lychee|rambutan|jackfruit|bamboo shoot|baby corn|preserved|in brine|in syrup|in tomato sauce)\b", blob):
        return "Canned & Jarred Goods"
    if re.search(r"\b(instant|cup noodle|cup noodles|ramen|pancit canton|maggi|ready to eat|ready meal|soup mix|instant noodles|2-minute|quick cook|mama noodles|indomie|yum yum)\b", blob):
        return "Instant Foods"
    return DEFAULT_CATEGORY

HTTP_HEADERS = {
    "User-Agent": "DinuMarketBarcodePipeline/1.0 (+https://dinumarket.co.il)",
    "Accept": "application/json, text/html, */*",
}
REQUEST_TIMEOUT = 20


def load_project_env() -> None:
    """Load environment variables from root .env and Website/.env without clobbering existing values."""
    root_dir = Path(__file__).resolve().parent
    candidates = [
        root_dir / ".env",
        root_dir / "Website" / ".env",
        root_dir / "Website" / ".env.local",
    ]
    for env_path in candidates:
        if env_path.is_file():
            load_dotenv(dotenv_path=env_path, override=False)


def get_config() -> Dict[str, str]:
    load_project_env()
    supabase_url = (os.getenv("SUPABASE_URL") or "https://altzvjhhuetgswrigrdy.supabase.co").strip().rstrip("/")
    service_role_key = (os.getenv("SUPABASE_SERVICE_ROLE_KEY") or "").strip()
    storage_bucket = (os.getenv("SUPABASE_STORAGE_BUCKET") or "Product Images").strip()
    products_table = (os.getenv("SUPABASE_PRODUCTS_TABLE") or "Product lists").strip()
    openai_api_key = (os.getenv("OPENAI_API_KEY") or "").strip()

    if not service_role_key:
        raise RuntimeError(
            "SUPABASE_SERVICE_ROLE_KEY is not set. Add it to Website/.env or .env before running pipeline.py."
        )

    return {
        "SUPABASE_URL": supabase_url,
        "SUPABASE_SERVICE_ROLE_KEY": service_role_key,
        "SUPABASE_STORAGE_BUCKET": storage_bucket,
        "SUPABASE_PRODUCTS_TABLE": products_table,
        "OPENAI_API_KEY": openai_api_key,
    }


# ---------------------------------------------------------------------------
# Barcode & Excel Input Parsing (Excel .xlsx/.xls, CLI args, JSON, Interactive)
# ---------------------------------------------------------------------------
EXCEL_EXTENSIONS = (".xlsx", ".xls")
REQUIRED_EXCEL_COLUMNS = ("Barcode", "Price", "Cost")
CURRENCY_CLEAN_RE = re.compile(r"(?:₪|\bNIS\b|\bILS\b|\bUSD\b|\bEUR\b|\$|€|£)", re.IGNORECASE)


def clean_barcode(raw: Any) -> str:
    """Preserve barcode as string (including leading zeros), stripping spaces/hyphens."""
    if raw is None:
        return ""
    s = re.sub(r"[\s\-]+", "", str(raw).strip())
    return s


def extract_excel_barcode(raw: Any) -> Tuple[str, Optional[str], Optional[str]]:
    """
    Extract a barcode from an Excel cell as text without scientific notation or '.0' suffixes.
    Returns (barcode_str, error_msg, review_flag).
      - Empty cells return ("", None, None).
      - Leading zeros are preserved whenever present in text cells.
      - Numeric cells that look like they may have lost a leading zero in Excel are flagged
        for review without guessing or reconstructing missing digits.
    """
    if raw is None:
        return ("", None, None)
    if isinstance(raw, bool):
        return (str(raw), "Barcode cell contains a boolean value instead of a barcode.", None)

    was_numeric = isinstance(raw, (int, float))
    if isinstance(raw, int):
        if raw < 0:
            return (str(raw), "Barcode cannot be negative.", None)
        bc = str(raw)
    elif isinstance(raw, float):
        if raw != raw or raw in (float("inf"), float("-inf")):
            return (str(raw), "Barcode cell contains NaN or Infinity.", None)
        if raw < 0:
            return (str(raw), "Barcode cannot be negative.", None)
        try:
            dec = Decimal(str(raw))
        except InvalidOperation:
            return (str(raw), f"Unparseable numeric barcode value: {raw}", None)
        if dec != dec.to_integral_value():
            return (format(dec, "f"), f"Barcode contains non-zero decimal digits: {raw}", None)
        bc = format(dec.to_integral_value(), "f")
    else:
        text = str(raw).strip()
        if not text:
            return ("", None, None)
        # Remove unnecessary internal spaces and hyphens
        compact = re.sub(r"[\s\-]+", "", text)
        # Handle stringified scientific notation (e.g. '8.901725100551E+12') if exported as text
        if re.fullmatch(r"\d+(?:\.\d+)?[eE][+-]?\d+", compact):
            try:
                dec = Decimal(compact)
                if dec == dec.to_integral_value():
                    compact = format(dec.to_integral_value(), "f")
            except InvalidOperation:
                pass
        # Strip trailing '.0' / '.00' from integer-valued barcode strings
        m_int_float = re.fullmatch(r"(\d+)\.0+", compact)
        if m_int_float:
            compact = m_int_float.group(1)
        bc = compact

    if not bc:
        return ("", None, None)

    review_flag: Optional[str] = None
    if was_numeric and bc.isdigit() and len(bc) in (7, 11, 12):
        review_flag = (
            f"Barcode '{bc}' was stored as a number in Excel (length {len(bc)}); "
            "verify leading zeros were not stripped by Excel."
        )

    return (bc, None, review_flag)


def validate_barcode(barcode: str) -> Tuple[bool, Optional[str]]:
    """Validate barcode format (digits only, standard retail length 8-14 digits)."""
    if not barcode:
        return (False, "Empty barcode.")
    if not barcode.isdigit():
        return (False, f"Invalid barcode '{barcode}': must contain digits only.")
    if not (8 <= len(barcode) <= 14):
        return (
            False,
            f"Invalid barcode '{barcode}': length {len(barcode)} is outside valid retail range (8-14 digits).",
        )
    return (True, None)


def parse_excel_monetary_value(raw: Any, field_name: str) -> Tuple[Optional[float], Optional[str]]:
    """
    Parse a Price or Cost cell from Excel (in NIS, no currency conversion).
    Returns (numeric_value_or_None, error_msg_or_None).
      - Empty cells return (None, None) — never silently replaced with 0.
      - Zero (0 / 0.00) is valid.
      - Negative or non-numeric values return (None, error_message).
    """
    if raw is None:
        return (None, None)
    if isinstance(raw, bool):
        return (None, f"Invalid {field_name} value '{raw}': expected a non-negative number.")

    if isinstance(raw, (int, float)):
        if isinstance(raw, float) and (raw != raw or raw in (float("inf"), float("-inf"))):
            return (None, f"Invalid {field_name} value '{raw}': NaN or Infinity is not allowed.")
        try:
            dec = Decimal(str(raw))
        except InvalidOperation:
            return (None, f"Invalid {field_name} value '{raw}': could not parse as number.")
    else:
        text = str(raw).strip()
        if not text:
            return (None, None)
        cleaned = CURRENCY_CLEAN_RE.sub("", text).strip()
        cleaned = cleaned.replace(",", "").replace(" ", "")
        if not cleaned:
            return (None, f"Invalid {field_name} value '{raw}': no numeric digits found.")
        try:
            dec = Decimal(cleaned)
        except InvalidOperation:
            return (None, f"Invalid {field_name} value '{raw}': must be a valid numeric value.")

    if not dec.is_finite():
        return (None, f"Invalid {field_name} value '{raw}': must be a finite number.")
    if dec < 0:
        return (None, f"Invalid {field_name} value '{raw}': negative values are not allowed.")

    rounded = float(dec.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))
    return (rounded, None)


def _normalize_header(val: Any) -> str:
    return re.sub(r"\s+", " ", str(val or "").strip()).lower()


def _select_worksheet_name(sheet_names: List[str], sheet_selector: Optional[str] = None) -> str:
    if not sheet_names:
        raise ValueError("The Excel workbook contains no worksheets.")
    if len(sheet_names) == 1 and not sheet_selector:
        return sheet_names[0]

    if sheet_selector:
        sel = sheet_selector.strip()
        if sel in sheet_names:
            return sel
        for name in sheet_names:
            if name.lower() == sel.lower():
                return name
        if sel.isdigit():
            idx = int(sel)
            if 1 <= idx <= len(sheet_names):
                return sheet_names[idx - 1]
        raise ValueError(
            f"Worksheet '{sheet_selector}' not found. Available worksheets: {', '.join(sheet_names)}"
        )

    print("Multiple worksheets found in Excel workbook:")
    for i, name in enumerate(sheet_names, start=1):
        print(f"  [{i}] {name}")
    choice = input("Select worksheet by number or name [1]: ").strip()
    if not choice:
        return sheet_names[0]
    return _select_worksheet_name(sheet_names, choice)


def _read_excel_sheet_matrix(path: Path, sheet_selector: Optional[str] = None) -> Tuple[str, List[List[Any]]]:
    """Read an .xlsx or .xls worksheet into a 2D list of raw cell values."""
    ext = path.suffix.lower()
    if ext == ".xlsx":
        try:
            import openpyxl
        except ImportError as exc:
            raise RuntimeError("Missing dependency 'openpyxl'. Install it with: pip install openpyxl") from exc

        wb = openpyxl.load_workbook(filename=path, data_only=True, read_only=False)
        try:
            selected_name = _select_worksheet_name(list(wb.sheetnames), sheet_selector)
            ws = wb[selected_name]
            matrix = [list(row) for row in ws.iter_rows(values_only=True)]
        finally:
            wb.close()
        return (selected_name, matrix)

    if ext == ".xls":
        try:
            import xlrd
        except ImportError as exc:
            raise RuntimeError("Missing dependency 'xlrd'. Install it with: pip install xlrd") from exc

        wb = xlrd.open_workbook(filename=str(path))
        selected_name = _select_worksheet_name(list(wb.sheet_names()), sheet_selector)
        ws = wb.sheet_by_name(selected_name)
        matrix = []
        for r_idx in range(ws.nrows):
            row_vals: List[Any] = []
            for c_idx in range(ws.ncols):
                cell = ws.cell(r_idx, c_idx)
                if cell.ctype in (xlrd.XL_CELL_EMPTY, xlrd.XL_CELL_BLANK):
                    row_vals.append(None)
                elif cell.ctype == xlrd.XL_CELL_BOOLEAN:
                    row_vals.append(bool(cell.value))
                else:
                    row_vals.append(cell.value)
            matrix.append(row_vals)
        return (selected_name, matrix)

    raise ValueError(f"Unsupported Excel file format '{ext}'. Supported formats: .xlsx, .xls")


def load_rows_from_excel(
    path: Path,
    sheet_selector: Optional[str] = None,
) -> Tuple[str, List[Dict[str, Any]]]:
    """
    Load rows from an uploaded Excel (.xlsx/.xls) file, locating Barcode, Price,
    and Cost columns strictly by heading name (any order, extra columns allowed).
    Raises ValueError if any required heading is missing.
    """
    if not path.is_file():
        raise FileNotFoundError(f"Excel file not found: {path}")

    sheet_name, matrix = _read_excel_sheet_matrix(path, sheet_selector)
    if not matrix:
        raise ValueError(f"Worksheet '{sheet_name}' is empty.")

    # Find header row (first non-empty row)
    header_row_idx: Optional[int] = None
    for idx, row in enumerate(matrix):
        if any(cell is not None and str(cell).strip() != "" for cell in row):
            header_row_idx = idx
            break

    if header_row_idx is None:
        raise ValueError(f"Worksheet '{sheet_name}' contains no header row.")

    header_row = matrix[header_row_idx]
    col_map: Dict[str, int] = {}
    found_headers: List[str] = []
    for col_idx, cell in enumerate(header_row):
        norm = _normalize_header(cell)
        if norm:
            found_headers.append(str(cell).strip())
            if norm not in col_map:
                col_map[norm] = col_idx

    missing_cols = [col for col in REQUIRED_EXCEL_COLUMNS if col.lower() not in col_map]
    if missing_cols:
        raise ValueError(
            f"Missing required Excel column(s) in worksheet '{sheet_name}': {', '.join(missing_cols)}. "
            f"Found headings: {found_headers}"
        )

    bc_col = col_map["barcode"]
    price_col = col_map["price"]
    cost_col = col_map["cost"]

    rows: List[Dict[str, Any]] = []
    for offset, raw_row in enumerate(matrix[header_row_idx + 1:], start=header_row_idx + 2):
        def _cell(c_idx: int) -> Any:
            return raw_row[c_idx] if c_idx < len(raw_row) else None

        rows.append(
            {
                "excel_row": offset,
                "raw_barcode": _cell(bc_col),
                "raw_price": _cell(price_col),
                "raw_cost": _cell(cost_col),
            }
        )

    return (sheet_name, rows)


def parse_barcodes_from_text(text: str) -> List[str]:
    tokens = re.split(r"[\s,;]+", text.strip())
    seen = set()
    result: List[str] = []
    for tok in tokens:
        bc = clean_barcode(tok)
        if bc and bc not in seen:
            seen.add(bc)
            result.append(bc)
    return result


def load_barcodes_from_json(path: Path) -> List[str]:
    raw_data = json.loads(path.read_text(encoding="utf-8"))
    extracted: List[str] = []
    if isinstance(raw_data, list):
        for item in raw_data:
            if isinstance(item, dict):
                val = item.get("barcode") or item.get("Bar Code") or item.get("ean") or item.get("upc")
                bc = clean_barcode(val)
            else:
                bc = clean_barcode(item)
            if bc:
                extracted.append(bc)
    elif isinstance(raw_data, dict):
        items = raw_data.get("barcodes") or raw_data.get("products") or []
        for item in items:
            bc = clean_barcode(item.get("barcode") if isinstance(item, dict) else item)
            if bc:
                extracted.append(bc)
    # Deduplicate while preserving order
    return list(dict.fromkeys(extracted))


def collect_input_source(argv: List[str]) -> Dict[str, Any]:
    """
    Parse CLI arguments or interactive input.
    Returns either:
      {"mode": "excel", "path": Path, "sheet": Optional[str]}
      {"mode": "barcodes", "barcodes": List[str]}
    """
    args = list(argv[1:])
    sheet_selector: Optional[str] = None
    positional: List[str] = []

    i = 0
    while i < len(args):
        tok = args[i]
        if tok in ("--sheet", "-s"):
            if i + 1 >= len(args):
                raise ValueError("Flag --sheet requires a worksheet name or 1-based index.")
            sheet_selector = args[i + 1]
            i += 2
        elif tok.startswith("--sheet="):
            sheet_selector = tok.split("=", 1)[1]
            i += 1
        else:
            positional.append(tok)
            i += 1

    if positional:
        if len(positional) == 1:
            candidate = positional[0].strip().strip('"').strip("'")
            lower = candidate.lower()
            if lower.endswith(EXCEL_EXTENSIONS):
                return {"mode": "excel", "path": Path(candidate), "sheet": sheet_selector}
            if lower.endswith(".json"):
                json_path = Path(candidate)
                if not json_path.is_file():
                    raise FileNotFoundError(f"JSON barcode file not found: {json_path}")
                return {"mode": "barcodes", "barcodes": load_barcodes_from_json(json_path)}

        barcodes: List[str] = []
        for arg in positional:
            p = Path(arg.strip().strip('"').strip("'"))
            if arg.lower().endswith(".json") and p.is_file():
                barcodes.extend(load_barcodes_from_json(p))
            else:
                barcodes.extend(parse_barcodes_from_text(arg))
        return {"mode": "barcodes", "barcodes": list(dict.fromkeys(barcodes))}

    raw_input = input(
        "Enter a barcode, list of barcodes, or path to an Excel (.xlsx/.xls) / JSON file: "
    ).strip()
    unquoted = raw_input.strip('"').strip("'")
    if unquoted.lower().endswith(EXCEL_EXTENSIONS):
        return {"mode": "excel", "path": Path(unquoted), "sheet": sheet_selector}
    if unquoted.lower().endswith(".json") and Path(unquoted).is_file():
        return {"mode": "barcodes", "barcodes": load_barcodes_from_json(Path(unquoted))}
    return {"mode": "barcodes", "barcodes": parse_barcodes_from_text(raw_input)}


def collect_input_barcodes(argv: List[str]) -> List[str]:
    """Backwards-compatible helper returning a list of barcodes for non-Excel inputs."""
    src = collect_input_source(argv)
    if src["mode"] == "barcodes":
        return src["barcodes"]
    _, rows = load_rows_from_excel(src["path"], src.get("sheet"))
    result: List[str] = []
    for row in rows:
        bc, err, _ = extract_excel_barcode(row["raw_barcode"])
        if bc and not err:
            result.append(bc)
    return list(dict.fromkeys(result))


# ---------------------------------------------------------------------------
# Helpers: Product Name Capitalisation, Slugify, Origin & Ingredients Cleaning
# ---------------------------------------------------------------------------
MEASUREMENT_QUANTITY_RE = re.compile(
    r"^\d+(?:[.,]\d+)?(?:mg|g|kg|ml|cl|dl|l|oz|lb|lbs|fl|pcs|pk|%)?$",
    re.IGNORECASE,
)
STANDALONE_MEASUREMENT_UNITS = frozenset(
    {"mg", "g", "kg", "ml", "mL", "cl", "dl", "l", "L", "oz", "lb", "lbs", "fl", "pcs", "pk"}
)
LEADING_OPEN_PUNCT = "([{\"'‘“"


def _normalize_product_name_segment(segment: str) -> str:
    """Normalise a single word or hyphenated component according to Product Name rules."""
    if not segment:
        return segment

    # Rule 4: Preserve segments that are already entirely uppercase (ALL CAPS)
    letters = [ch for ch in segment if ch.isalpha()]
    if letters and all(ch.isupper() for ch in letters):
        return segment

    # Rule 5: Preserve recognised measurement units and numeric quantities (e.g. 250g, 500ml, 1kg, 2L)
    stripped_core = segment.strip("()[]{}.,;:!?\"'‘’“”")
    if stripped_core and (
        MEASUREMENT_QUANTITY_RE.fullmatch(stripped_core)
        or stripped_core in STANDALONE_MEASUREMENT_UNITS
    ):
        return segment

    # Rules 6, 7 & 9: Find the first character after any leading opening punctuation;
    # if it is a lowercase letter, uppercase ONLY that character and preserve the rest.
    idx = 0
    while idx < len(segment) and segment[idx] in LEADING_OPEN_PUNCT:
        idx += 1

    if idx < len(segment) and segment[idx].islower():
        return segment[:idx] + segment[idx].upper() + segment[idx + 1:]

    return segment


def normalize_product_name(raw_name: Any) -> str:
    """
    Capitalise the first letter of every word (including hyphenated components and
    conjunctions/articles/prepositions) while preserving ALL CAPS words, existing
    brand-name capitalisation, apostrophes, punctuation, Unicode/accented letters,
    and recognised measurement units (e.g. 250g, 500ml, 1kg, 2L).
    """
    if raw_name is None:
        return ""

    text = re.sub(r"\s+", " ", str(raw_name)).strip()
    if not text:
        return ""

    normalized_words: List[str] = []
    for word in text.split(" "):
        if "-" in word:
            # Rule 8: Capitalise each component of hyphenated words while preserving uppercase parts
            parts = [_normalize_product_name_segment(part) for part in word.split("-")]
            normalized_words.append("-".join(parts))
        else:
            normalized_words.append(_normalize_product_name_segment(word))

    return " ".join(normalized_words)


def slugify(text: str, max_len: int = 64) -> str:
    s = re.sub(r"[^a-zA-Z0-9]+", "_", str(text or "product").strip().lower())
    s = re.sub(r"_+", "_", s).strip("_")
    return (s[:max_len].strip("_") or "product")


def clean_origin_country(raw_origin: str) -> str:
    if not raw_origin:
        return ""
    # Strip language prefixes like "en:india" and pick the primary country
    cleaned = re.sub(r"\b[a-z]{2}:", "", str(raw_origin), flags=re.IGNORECASE)
    parts = [p.strip() for p in re.split(r"[,;/|]", cleaned) if p.strip()]
    if not parts:
        return ""
    country = parts[0]
    country = re.sub(r"\s*\([^)]*\)\s*", "", country).strip()
    return country.title() if country.islower() else country


def clean_ingredients(raw_ingredients: str) -> str:
    if not raw_ingredients:
        return ""
    text = re.sub(r"\s+", " ", str(raw_ingredients)).strip()
    text = text.replace("_", "")
    # Normalize semicolons to commas for clean comma-separated ingredients
    text = re.sub(r"\s*;\s*", ", ", text)
    return text


# ---------------------------------------------------------------------------
# Helpers: Volume-Weight Identification & Formatting
# ---------------------------------------------------------------------------
_VW_PLACEHOLDERS = frozenset(
    {"", "none", "null", "n/a", "na", "unknown", "not available", "unavailable", "-", "—"}
)

_VW_UNIT_MAP: Dict[str, Tuple[str, str]] = {
    # unit_token -> (canonical_unit, kind: 'metric' | 'imperial' | 'count' | 'cl')
    "mg": ("mg", "metric"),
    "milligram": ("mg", "metric"),
    "milligrams": ("mg", "metric"),
    "milligramme": ("mg", "metric"),
    "milligrammes": ("mg", "metric"),
    "g": ("g", "metric"),
    "gm": ("g", "metric"),
    "gms": ("g", "metric"),
    "gr": ("g", "metric"),
    "gram": ("g", "metric"),
    "grams": ("g", "metric"),
    "gramme": ("g", "metric"),
    "grammes": ("g", "metric"),
    "kg": ("kg", "metric"),
    "kgs": ("kg", "metric"),
    "kilo": ("kg", "metric"),
    "kilos": ("kg", "metric"),
    "kilogram": ("kg", "metric"),
    "kilograms": ("kg", "metric"),
    "kilogramme": ("kg", "metric"),
    "kilogrammes": ("kg", "metric"),
    "ml": ("ml", "metric"),
    "mls": ("ml", "metric"),
    "cc": ("ml", "metric"),
    "milliliter": ("ml", "metric"),
    "milliliters": ("ml", "metric"),
    "millilitre": ("ml", "metric"),
    "millilitres": ("ml", "metric"),
    "cl": ("cl", "cl"),
    "centiliter": ("cl", "cl"),
    "centiliters": ("cl", "cl"),
    "centilitre": ("cl", "cl"),
    "centilitres": ("cl", "cl"),
    "l": ("L", "metric"),
    "lt": ("L", "metric"),
    "ltr": ("L", "metric"),
    "ltrs": ("L", "metric"),
    "liter": ("L", "metric"),
    "liters": ("L", "metric"),
    "litre": ("L", "metric"),
    "litres": ("L", "metric"),
    "fl oz": ("fl oz", "imperial"),
    "fl. oz": ("fl oz", "imperial"),
    "fl.oz": ("fl oz", "imperial"),
    "floz": ("fl oz", "imperial"),
    "fluid oz": ("fl oz", "imperial"),
    "fluid ounce": ("fl oz", "imperial"),
    "fluid ounces": ("fl oz", "imperial"),
    "oz": ("oz", "imperial"),
    "ounce": ("oz", "imperial"),
    "ounces": ("oz", "imperial"),
    "lb": ("lb", "imperial"),
    "lbs": ("lb", "imperial"),
    "pound": ("lb", "imperial"),
    "pounds": ("lb", "imperial"),
    "pc": ("pcs", "count"),
    "pcs": ("pcs", "count"),
    "piece": ("pcs", "count"),
    "pieces": ("pcs", "count"),
    "ct": ("pcs", "count"),
    "count": ("pcs", "count"),
    "capsule": ("capsules", "count"),
    "capsules": ("capsules", "count"),
    "cap": ("capsules", "count"),
    "caps": ("capsules", "count"),
    "tablet": ("tablets", "count"),
    "tablets": ("tablets", "count"),
    "tab": ("tablets", "count"),
    "tabs": ("tablets", "count"),
    "sachet": ("sachets", "count"),
    "sachets": ("sachets", "count"),
    "tea bag": ("tea bags", "count"),
    "tea bags": ("tea bags", "count"),
    "teabag": ("tea bags", "count"),
    "teabags": ("tea bags", "count"),
}

_VW_UNIT_PATTERN = (
    r"fl\.?\s*oz\.?|fluid\s+ounces?|fluid\s+oz\.?|tea\s*bags?|"
    r"milligram(?:me)?s?|kilogram(?:me)?s?|gram(?:me)?s?|millilit(?:re|er)s?|"
    r"centilit(?:re|er)s?|lit(?:re|er)s?|ounces?|pounds?|capsules?|tablets?|"
    r"sachets?|pieces?|count|mg|gms?|gr|g|kgs?|kilos?|kg|mls?|ml|cl|ltrs?|lt|l|"
    r"oz\.?|lbs?\.?|pcs?|ct|caps?|tabs?|cc"
)
_VW_NUM_PATTERN = r"\d+(?:[.,]\d+)?"

_VW_MULTIPACK_X_RE = re.compile(
    rf"(?<!\w)(\d+)\s*[x×\*]\s*({_VW_NUM_PATTERN})\s*({_VW_UNIT_PATTERN})(?![a-zA-Z])",
    re.IGNORECASE,
)
_VW_MULTIPACK_REV_RE = re.compile(
    rf"(?<!\w)({_VW_NUM_PATTERN})\s*({_VW_UNIT_PATTERN})\s*[x×\*]\s*(\d+)(?![a-zA-Z\d])",
    re.IGNORECASE,
)
_VW_MULTIPACK_OF_RE = re.compile(
    rf"(?<!\w)(?:pack\s+of\s+)?(\d+)\s+"
    r"(?:bottles?|cans?|packs?|packets?|pouches?|sachets?|bags?|bars?|cups?|boxes?|jars?|tins?|tubes?|pcs?|pieces?)\s*"
    rf"(?:of\s+|[,:\-]\s*|\s+)({_VW_NUM_PATTERN})\s*({_VW_UNIT_PATTERN})(?:\s*each)?(?![a-zA-Z])",
    re.IGNORECASE,
)
_VW_SINGLE_RE = re.compile(
    rf"(?<!\w)({_VW_NUM_PATTERN})\s*({_VW_UNIT_PATTERN})(?![a-zA-Z])",
    re.IGNORECASE,
)
_VW_GROSS_OR_SHIPPING_RE = re.compile(
    r"\b(?:gross\s+weight|shipping\s+weight|package\s+weight|packaging\s+weight|dimensions?)\b",
    re.IGNORECASE,
)
_VW_DRAINED_RE = re.compile(r"\bdrained(?:\s+weight)?\b", re.IGNORECASE)


def _format_vw_number(num_raw: str) -> Optional[str]:
    """Normalize a positive decimal number string, stripping unnecessary trailing zeros."""
    cleaned = num_raw.strip().replace(",", ".")
    try:
        dec = Decimal(cleaned)
    except InvalidOperation:
        return None
    if not dec.is_finite() or dec <= 0:
        return None
    normalized = dec.normalize()
    s = format(normalized, "f")
    if "." in s:
        s = s.rstrip("0").rstrip(".")
    return s or None


def _canonicalize_vw_unit(unit_raw: str) -> Optional[Tuple[str, str]]:
    key = re.sub(r"\s+", " ", unit_raw.strip().lower()).rstrip(".")
    return _VW_UNIT_MAP.get(key)


def _format_vw_pair(num_raw: str, unit_raw: str) -> Optional[Tuple[str, str]]:
    """Return (formatted_str, kind) e.g. ('400 ml', 'metric') or None."""
    num_str = _format_vw_number(num_raw)
    unit_info = _canonicalize_vw_unit(unit_raw)
    if not num_str or not unit_info:
        return None
    unit, kind = unit_info
    if kind == "cl":
        # Convert centilitres to millilitres (supported canonical metric unit)
        ml_dec = Decimal(num_str) * Decimal("10")
        ml_str = _format_vw_number(format(ml_dec, "f"))
        if not ml_str:
            return None
        return (f"{ml_str} ml", "metric")
    return (f"{num_str} {unit}", kind)


def format_volume_weight(raw: Any) -> Optional[str]:
    """
    Parse and format a product's net contents / volume / weight / quantity into a
    consistent string (e.g. '250 g', '400 ml', '1.5 L', '6 x 330 ml', '60 capsules').
    Prefers metric over imperial when both are present, strips descriptive labels,
    rejects placeholders/zeros/shipping weights, and returns None if unverified.
    """
    if raw is None:
        return None
    text = re.sub(r"\s+", " ", str(raw)).strip()
    if text.lower() in _VW_PLACEHOLDERS:
        return None

    # Remove explicit gross/shipping weight clauses so they are never mistaken for net contents
    segments = [seg.strip() for seg in re.split(r"[;\n|]+", text) if seg.strip()]
    non_shipping = [seg for seg in segments if not _VW_GROSS_OR_SHIPPING_RE.search(seg)]
    if not non_shipping:
        return None

    # Prefer non-drained segments when available; fall back to drained only if it's the sole verified measurement
    non_drained = [seg for seg in non_shipping if not _VW_DRAINED_RE.search(seg)]
    search_pool = non_drained if non_drained else non_shipping
    cleaned_text = " ; ".join(search_pool)

    # 1. Check multipack patterns first (e.g. "6 x 330 ml", "60 g x 6 packs", "6 bottles of 330ml each", "Pack of 12 sachets, 25g each")
    multipack_candidates: List[Tuple[str, str]] = []
    for pattern in (_VW_MULTIPACK_X_RE, _VW_MULTIPACK_OF_RE):
        for m in pattern.finditer(cleaned_text):
            count_int = int(m.group(1))
            if count_int <= 0:
                continue
            pair = _format_vw_pair(m.group(2), m.group(3))
            if pair:
                formatted_unit, kind = pair
                multipack_candidates.append((f"{count_int} x {formatted_unit}", kind))
    for m in _VW_MULTIPACK_REV_RE.finditer(cleaned_text):
        count_int = int(m.group(3))
        if count_int <= 0:
            continue
        pair = _format_vw_pair(m.group(1), m.group(2))
        if pair:
            formatted_unit, kind = pair
            multipack_candidates.append((f"{count_int} x {formatted_unit}", kind))

    if multipack_candidates:
        for val, kind in multipack_candidates:
            if kind == "metric":
                return val
        return multipack_candidates[0][0]

    # 2. Check single measurement patterns; prefer metric when both metric and imperial appear
    single_candidates: List[Tuple[str, str]] = []
    for m in _VW_SINGLE_RE.finditer(cleaned_text):
        pair = _format_vw_pair(m.group(1), m.group(2))
        if pair:
            single_candidates.append(pair)

    if not single_candidates:
        return None

    for val, kind in single_candidates:
        if kind == "metric":
            return val
    for val, kind in single_candidates:
        if kind == "imperial":
            return val
    return single_candidates[0][0]


def extract_volume_weight_from_snippets(
    barcode: str,
    ddg_snippets: List[Dict[str, str]],
    product_name: str = "",
) -> Optional[str]:
    """
    Extract a verified Volume-Weight from web search snippets ONLY when the snippet
    explicitly matches the target barcode (or strong product name match) to avoid
    picking up a different size variation.
    """
    if not ddg_snippets:
        return None
    bc_digits = clean_barcode(barcode)
    bc_no_leading = bc_digits.lstrip("0")
    name_tokens = [tok for tok in re.findall(r"[a-zA-Z0-9]{3,}", product_name.lower())]

    for snippet in ddg_snippets:
        blob = f"{snippet.get('title', '')} {snippet.get('body', '')}"
        blob_compact = re.sub(r"[\s\-]+", "", blob)
        barcode_matched = bool(
            bc_digits and (bc_digits in blob_compact or (len(bc_no_leading) >= 8 and bc_no_leading in blob_compact))
        )
        name_matched = bool(
            len(name_tokens) >= 2 and sum(1 for tok in name_tokens[:4] if tok in blob.lower()) >= 2
        )
        if not (barcode_matched or name_matched):
            continue

        # Prefer title first (usually contains the exact product size), then body
        for candidate_text in (snippet.get("title", ""), snippet.get("body", "")):
            vw = format_volume_weight(candidate_text)
            if vw:
                return vw
    return None


# ---------------------------------------------------------------------------
# Step 3: Data Scraping (Open Food Facts v2 + DuckDuckGo Fallback + OpenAI)
# ---------------------------------------------------------------------------
def query_open_food_facts(barcode: str) -> Dict[str, Any]:
    url = f"https://world.openfoodfacts.org/api/v2/product/{barcode}.json"
    try:
        resp = requests.get(url, headers=HTTP_HEADERS, timeout=REQUEST_TIMEOUT)
        if resp.status_code != 200:
            return {}
        payload = resp.json()
        if payload.get("status") != 1:
            return {}
        p = payload.get("product") or {}

        product_name = (
            p.get("product_name_en")
            or p.get("product_name")
            or p.get("generic_name_en")
            or p.get("generic_name")
            or ""
        ).strip()

        brand = (p.get("brands") or "").split(",")[0].strip()

        raw_origin = (
            p.get("origins")
            or p.get("manufacturing_places")
            or (p.get("origins_tags") or [""])[0]
            or p.get("countries")
            or ""
        )
        origin = clean_origin_country(str(raw_origin))

        ingredients = clean_ingredients(
            p.get("ingredients_text_en")
            or p.get("ingredients_text")
            or ""
        )

        categories_raw = str(p.get("categories") or "")
        image_url = (
            p.get("image_front_url")
            or p.get("image_url")
            or (p.get("selected_images", {}).get("front", {}).get("display", {}).get("en"))
            or ""
        ).strip()

        # Extract net contents / Volume-Weight from structured Open Food Facts fields
        raw_quantity_candidates: List[str] = []
        if p.get("quantity"):
            raw_quantity_candidates.append(str(p.get("quantity")).strip())
        if p.get("product_quantity"):
            pq_unit = str(p.get("product_quantity_unit") or "").strip()
            raw_quantity_candidates.append(f"{p.get('product_quantity')} {pq_unit}".strip())
        if p.get("net_weight_value"):
            nw_unit = str(p.get("net_weight_unit") or "").strip()
            raw_quantity_candidates.append(f"{p.get('net_weight_value')} {nw_unit}".strip())

        quantity_raw = raw_quantity_candidates[0] if raw_quantity_candidates else ""
        volume_weight: Optional[str] = None
        for cand in raw_quantity_candidates:
            vw = format_volume_weight(cand)
            if vw:
                volume_weight = vw
                break
        if not volume_weight and product_name:
            volume_weight = format_volume_weight(product_name)

        return {
            "product_name": product_name,
            "brand": brand,
            "origin": origin,
            "ingredients": ingredients,
            "categories_raw": categories_raw,
            "image_url": image_url,
            "quantity_raw": quantity_raw,
            "volume_weight": volume_weight,
            "volume_weight_source": "Open Food Facts" if volume_weight else None,
            "source": "Open Food Facts",
        }
    except Exception as exc:
        print(f"  [OFF Warning] {barcode}: {exc}")
        return {}


def query_duckduckgo_text(barcode: str, known_name: str = "") -> List[Dict[str, str]]:
    if DDGS is None:
        return []
    query = f'"{barcode}" {known_name} ingredients brand origin'.strip()
    try:
        with DDGS() as ddgs:
            results = list(ddgs.text(query, max_results=5))
        return [
            {
                "title": str(r.get("title") or "").strip(),
                "body": str(r.get("body") or "").strip(),
                "href": str(r.get("href") or "").strip(),
            }
            for r in results
        ]
    except Exception as exc:
        print(f"  [DDG Text Warning] {barcode}: {exc}")
        return []


def query_duckduckgo_image(barcode: str, product_name: str = "", brand: str = "") -> str:
    if DDGS is None:
        return ""
    query = " ".join(part for part in [brand, product_name, barcode, "product"] if part).strip()
    if not query:
        query = f"{barcode} food product"
    try:
        with DDGS() as ddgs:
            results = list(ddgs.images(query, max_results=5))
        for item in results:
            img_url = str(item.get("image") or "").strip()
            if img_url.startswith(("http://", "https://")):
                return img_url
    except Exception as exc:
        print(f"  [DDG Image Warning] {barcode}: {exc}")
    return ""


def normalize_with_openai(
    barcode: str,
    off_data: Dict[str, Any],
    ddg_snippets: List[Dict[str, str]],
    openai_api_key: str,
) -> Dict[str, Any]:
    """Use OpenAI gpt-4o-mini (JSON output) to normalize fields, map category, and verify Volume-Weight."""
    if not openai_api_key or OpenAI is None:
        return {}

    client = OpenAI(api_key=openai_api_key)
    prompt = {
        "barcode": barcode,
        "open_food_facts": {
            "product_name": off_data.get("product_name", ""),
            "brand": off_data.get("brand", ""),
            "origin": off_data.get("origin", ""),
            "ingredients": off_data.get("ingredients", ""),
            "categories_raw": off_data.get("categories_raw", ""),
            "quantity_raw": off_data.get("quantity_raw", ""),
            "volume_weight": off_data.get("volume_weight") or "",
        },
        "web_search_snippets": ddg_snippets[:5],
        "allowed_categories": ALLOWED_CATEGORIES,
    }

    system_msg = (
        "You are a grocery product data normalizer. Given Open Food Facts data and/or web search snippets "
        "for a food barcode, return a strict JSON object with keys: "
        '"product_name", "brand", "origin", "ingredients", "category", "Volume-Weight". '
        "Rules:\n"
        f'- "category" MUST be an EXACT match from this list: {json.dumps(ALLOWED_CATEGORIES)}. '
        f'If uncertain, use "{DEFAULT_CATEGORY}".\n'
        '- "origin" must be the country where the product is produced/originates (plain country name, no notes).\n'
        '- "ingredients" must be a clean comma-separated English string (or "" if unavailable).\n'
        '- "Volume-Weight" must be the verified net contents, volume, weight, or quantity of the EXACT product '
        "associated with this barcode (never gross/shipping weight, packaging dimensions, or another size variation). "
        'Format with a single space between number and unit (e.g., "250 g", "400 ml", "1.5 L", "6 x 330 ml", "60 capsules", '
        '"20 tea bags"), prefer metric over imperial when both appear, strip labels like "Net Weight" or "Approx", '
        "and return null if it cannot be reliably verified from the input data. Never estimate or output 'Unknown'/'N/A'/'0'.\n"
        "- Do not invent facts that are not supported by the input data."
    )

    try:
        resp = client.chat.completions.create(
            model="gpt-4o-mini",
            response_format={"type": "json_object"},
            temperature=0.0,
            messages=[
                {"role": "system", "content": system_msg},
                {"role": "user", "content": json.dumps(prompt, ensure_ascii=False)},
            ],
        )
        content = resp.choices[0].message.content or "{}"
        parsed = json.loads(content)
        category = str(parsed.get("category") or "").strip()
        if category not in ALLOWED_CATEGORIES:
            category = DEFAULT_CATEGORY
        raw_vw = parsed.get("Volume-Weight")
        if raw_vw is None:
            raw_vw = parsed.get("volume_weight")
        formatted_vw = format_volume_weight(raw_vw)
        return {
            "product_name": str(parsed.get("product_name") or "").strip(),
            "brand": str(parsed.get("brand") or "").strip(),
            "origin": clean_origin_country(str(parsed.get("origin") or "")),
            "ingredients": clean_ingredients(str(parsed.get("ingredients") or "")),
            "category": category,
            "volume_weight": formatted_vw,
        }
    except Exception as exc:
        print(f"  [OpenAI Warning] {barcode}: {exc} — falling back to default category '{DEFAULT_CATEGORY}'.")
        return {}


def enrich_barcode_metadata(barcode: str, openai_api_key: str) -> Dict[str, Any]:
    off_data = query_open_food_facts(barcode)

    product_name = off_data.get("product_name", "")
    brand = off_data.get("brand", "")
    origin = off_data.get("origin", "")
    ingredients = off_data.get("ingredients", "")
    image_url = off_data.get("image_url", "")
    volume_weight: Optional[str] = off_data.get("volume_weight")
    volume_weight_source: Optional[str] = off_data.get("volume_weight_source")

    ddg_snippets: List[Dict[str, str]] = []
    if not (product_name and brand and origin and ingredients and volume_weight):
        ddg_snippets = query_duckduckgo_text(barcode, known_name=product_name)
        # Lightweight heuristic extraction if OpenAI is not configured
        if not product_name and ddg_snippets:
            first_title = ddg_snippets[0].get("title", "")
            product_name = re.split(r"\s*[\-|•|]\s*", first_title)[0].strip()
        if not volume_weight and ddg_snippets:
            snippet_vw = extract_volume_weight_from_snippets(barcode, ddg_snippets, product_name=product_name)
            if snippet_vw:
                volume_weight = snippet_vw
                volume_weight_source = "Web Search"

    category = infer_category_from_keywords(product_name, off_data.get("categories_raw", ""), ingredients)
    if openai_api_key:
        ai_data = normalize_with_openai(barcode, off_data, ddg_snippets, openai_api_key)
        if ai_data:
            product_name = ai_data.get("product_name") or product_name
            brand = ai_data.get("brand") or brand
            origin = ai_data.get("origin") or origin
            ingredients = ai_data.get("ingredients") or ingredients
            category = ai_data.get("category") if ai_data.get("category") in ALLOWED_CATEGORIES else category
            if ai_data.get("volume_weight"):
                volume_weight = ai_data["volume_weight"]
                volume_weight_source = volume_weight_source or "OpenAI"

    if not product_name:
        raise ValueError(f"Could not find product information for barcode {barcode} via Open Food Facts or web search.")

    if not image_url:
        image_url = query_duckduckgo_image(barcode, product_name=product_name, brand=brand)

    product_name = normalize_product_name(product_name)

    return {
        "barcode": barcode,
        "product_name": product_name,
        "brand": brand,
        "origin": origin,
        "ingredients": ingredients,
        "category": category if category in ALLOWED_CATEGORIES else DEFAULT_CATEGORY,
        "image_url": image_url,
        "volume_weight": volume_weight,
        "volume_weight_source": volume_weight_source,
    }


# ---------------------------------------------------------------------------
# Step 4: Image Download, Background Removal & Supabase Storage Upload
# ---------------------------------------------------------------------------
# Configurable OpenCV HSV thresholds (H: 0-179, S: 0-255, V: 0-255) for
# protecting green and yellow product packaging during background removal.
PACKAGING_COLOR_THRESHOLDS: Dict[str, Any] = {
    "green": {
        "ranges": [
            # Emerald, lime, forest, dark green packaging
            {"h_min": 35, "h_max": 90, "s_min": 35, "s_max": 255, "v_min": 35, "v_max": 255},
        ],
        "min_center_ratio": 0.06,
        "bg_border_ratio": 0.60,
    },
    "yellow": {
        "ranges": [
            # Bright yellow, golden yellow, dark yellow, mustard yellow
            {"h_min": 15, "h_max": 35, "s_min": 40, "s_max": 255, "v_min": 75, "v_max": 255},
            # Light / pale pastel yellow (kept above neutral studio white/gray saturation)
            {"h_min": 18, "h_max": 35, "s_min": 22, "s_max": 255, "v_min": 180, "v_max": 255},
        ],
        "min_center_ratio": 0.06,
        "bg_border_ratio": 0.60,
    },
}


def _build_hsv_color_mask(hsv: Any, ranges: List[Dict[str, int]]) -> Any:
    """Build a boolean mask of pixels matching any configured HSV range."""
    import cv2
    import numpy as np

    mask = np.zeros(hsv.shape[:2], dtype=bool)
    for rng in ranges:
        lower = np.array([rng["h_min"], rng["s_min"], rng["v_min"]], dtype=np.uint8)
        upper = np.array([rng["h_max"], rng["s_max"], rng["v_max"]], dtype=np.uint8)
        mask |= cv2.inRange(hsv, lower, upper) > 0
    return mask


def detect_protected_packaging_colors(
    rgb: Any,
    thresholds: Optional[Dict[str, Any]] = None,
    border_px: int = 5,
) -> Dict[str, Any]:
    """
    Detect green and/or yellow packaging in the center product region while checking
    the outer border to distinguish product packaging from green/yellow backgrounds.
    """
    import cv2
    import numpy as np

    cfg = thresholds or PACKAGING_COLOR_THRESHOLDS
    h, w = rgb.shape[:2]
    if h == 0 or w == 0:
        return {
            "green_detected": False,
            "yellow_detected": False,
            "both_detected": False,
            "protected_colors": [],
            "green_bg_detected": False,
            "yellow_bg_detected": False,
            "center_green_ratio": 0.0,
            "center_yellow_ratio": 0.0,
            "border_green_ratio": 0.0,
            "border_yellow_ratio": 0.0,
            "green_mask": np.zeros((h, w), dtype=bool),
            "yellow_mask": np.zeros((h, w), dtype=bool),
        }

    hsv = cv2.cvtColor(rgb, cv2.COLOR_RGB2HSV)
    green_mask = _build_hsv_color_mask(hsv, cfg["green"]["ranges"])
    yellow_mask = _build_hsv_color_mask(hsv, cfg["yellow"]["ranges"])

    # Center product region (15% inset) vs. outer border
    y0, y1 = int(round(h * 0.15)), max(int(round(h * 0.85)), int(round(h * 0.15)) + 1)
    x0, x1 = int(round(w * 0.15)), max(int(round(w * 0.85)), int(round(w * 0.15)) + 1)
    center_green_ratio = float(np.mean(green_mask[y0:y1, x0:x1]))
    center_yellow_ratio = float(np.mean(yellow_mask[y0:y1, x0:x1]))

    b = max(1, min(border_px, h // 2, w // 2))
    border_mask = np.zeros((h, w), dtype=bool)
    border_mask[:b, :] = True
    border_mask[-b:, :] = True
    border_mask[:, :b] = True
    border_mask[:, -b:] = True

    border_green_ratio = float(np.mean(green_mask[border_mask]))
    border_yellow_ratio = float(np.mean(yellow_mask[border_mask]))

    green_detected = center_green_ratio >= cfg["green"]["min_center_ratio"]
    yellow_detected = center_yellow_ratio >= cfg["yellow"]["min_center_ratio"]
    green_bg_detected = border_green_ratio >= cfg["green"]["bg_border_ratio"]
    yellow_bg_detected = border_yellow_ratio >= cfg["yellow"]["bg_border_ratio"]

    protected_colors: List[str] = []
    if green_detected:
        protected_colors.append("green")
    if yellow_detected:
        protected_colors.append("yellow")

    return {
        "green_detected": green_detected,
        "yellow_detected": yellow_detected,
        "both_detected": green_detected and yellow_detected,
        "protected_colors": protected_colors,
        "green_bg_detected": green_bg_detected,
        "yellow_bg_detected": yellow_bg_detected,
        "center_green_ratio": round(center_green_ratio, 4),
        "center_yellow_ratio": round(center_yellow_ratio, 4),
        "border_green_ratio": round(border_green_ratio, 4),
        "border_yellow_ratio": round(border_yellow_ratio, 4),
        "green_mask": green_mask,
        "yellow_mask": yellow_mask,
    }


def has_studio_light_border(
    rgb: Any,
    border_px: int = 5,
    max_saturation: int = 25,
    min_brightness: float = 215.0,
    min_ratio: float = 0.75,
) -> bool:
    """
    Return True if at least `min_ratio` (75%) of the outer `border_px` (5px) border
    pixels have low saturation (max(R,G,B) - min(R,G,B) < 25) and high brightness
    (mean(R,G,B) > 215).
    """
    import numpy as np

    h, w = rgb.shape[:2]
    if h == 0 or w == 0:
        return False

    b = max(1, min(border_px, h // 2, w // 2))
    border_mask = np.zeros((h, w), dtype=bool)
    border_mask[:b, :] = True
    border_mask[-b:, :] = True
    border_mask[:, :b] = True
    border_mask[:, -b:] = True

    border_rgb = rgb[border_mask].astype(np.int16)
    saturation = border_rgb.max(axis=1) - border_rgb.min(axis=1)
    brightness = border_rgb.mean(axis=1)
    is_studio = (saturation < max_saturation) & (brightness > min_brightness)
    return float(np.mean(is_studio)) >= min_ratio


def is_tightly_cropped_package(
    rgb: Any,
    border_px: int = 5,
    color_info: Optional[Dict[str, Any]] = None,
) -> bool:
    """
    Detect already tightly-cropped edge-to-edge product photos (common on Open Food Facts,
    e.g. a green or yellow carton/pouch filling ~100% of the frame with no surrounding
    background). Such images have high graphic edge density and strong color variation
    across the outer 5px border and corners, so running rembg would erase the packaging.
    """
    import cv2
    import numpy as np

    h, w = rgb.shape[:2]
    if h < 20 or w < 20:
        return False

    b = max(1, min(border_px, h // 4, w // 4))
    border = np.concatenate(
        [
            rgb[:b, :].reshape(-1, 3),
            rgb[-b:, :].reshape(-1, 3),
            rgb[:, :b].reshape(-1, 3),
            rgb[:, -b:].reshape(-1, 3),
        ],
        axis=0,
    ).astype(np.float32)

    border_std_mean = float(border.std(axis=0).mean())
    corners = np.array(
        [rgb[2, 2], rgb[2, w - 3], rgb[h - 3, 2], rgb[h - 3, w - 3]],
        dtype=np.float32,
    )
    corner_spread = float(np.linalg.norm(corners - corners.mean(axis=0), axis=1).max())

    edges = cv2.Canny(rgb, 80, 160)
    border_edges = np.concatenate(
        [
            edges[:b, :].ravel(),
            edges[-b:, :].ravel(),
            edges[:, :b].ravel(),
            edges[:, -b:].ravel(),
        ]
    )
    border_edge_density = float(np.mean(border_edges > 0))

    if border_edge_density >= 0.10 and (border_std_mean >= 38.0 or corner_spread >= 85.0):
        return True

    # Smooth-edged green/yellow pouches tightly cropped to the frame (high border color
    # variance + partial green/yellow along edges, distinct from a uniform colored backdrop)
    if color_info and (color_info.get("green_detected") or color_info.get("yellow_detected")):
        bg_y = float(color_info.get("border_yellow_ratio", 0.0))
        bg_g = float(color_info.get("border_green_ratio", 0.0))
        if (
            border_edge_density >= 0.06
            and border_std_mean >= 45.0
            and ((0.20 <= bg_y < 0.70) or (0.20 <= bg_g < 0.70))
        ):
            return True

    return False


def _reinforce_protected_color_mask(
    fg_mask: Any,
    color_info: Dict[str, Any],
    border_px: int = 5,
) -> Any:
    """
    Protect green and/or yellow packaging pixels that were mistakenly dropped by rembg,
    without absorbing green/yellow background elements touching the image border.
    """
    import cv2
    import numpy as np

    h, w = fg_mask.shape[:2]
    protected = np.zeros((h, w), dtype=bool)
    if color_info["green_detected"] and not color_info["green_bg_detected"]:
        protected |= color_info["green_mask"]
    if color_info["yellow_detected"] and not color_info["yellow_bg_detected"]:
        protected |= color_info["yellow_mask"]

    if not np.any(protected) or not np.any(fg_mask):
        return fg_mask

    # Keep only protected-color components that do NOT touch the outer border and
    # either overlap or lie within a small margin of the detected foreground object.
    b = max(1, min(border_px, h // 4, w // 4))
    border_mask = np.zeros((h, w), dtype=bool)
    border_mask[:b, :] = True
    border_mask[-b:, :] = True
    border_mask[:, :b] = True
    border_mask[:, -b:] = True

    fg_dilated = cv2.dilate(
        fg_mask.astype(np.uint8),
        np.ones((7, 7), dtype=np.uint8),
        iterations=1,
    ) > 0

    num_labels, labels = cv2.connectedComponents(protected.astype(np.uint8), connectivity=4)
    reinforced = fg_mask.copy()
    for lbl in range(1, num_labels):
        comp = labels == lbl
        if np.any(comp & border_mask):
            continue
        if np.any(comp & fg_dilated):
            reinforced |= comp
    return reinforced


def remove_background_with_metadata(
    img: Image.Image,
    thresholds: Optional[Dict[str, Any]] = None,
) -> Tuple[Image.Image, Dict[str, Any]]:
    """
    Multi-stage background removal with unified protection for green, yellow, and
    combined green+yellow packaging:
      - Stage A:  Clean white/light-gray studio border -> cv2.floodFill from all 4 corners
                  (tighter tolerance (14, 14, 14) when yellow packaging is detected to protect
                  pale yellow edges; (18, 18, 18) otherwise).
      - Stage A2: Tightly-cropped edge-to-edge packaging (no background present) -> keep
                  the full product image intact (alpha = 255) so rembg never erases the box.
      - Stage B:  Non-white background -> rembg (birefnet-general-lite), gentler alpha threshold
                  (> 15 when green/yellow detected, else > 20), colour-protected reinforcement,
                  and interior hole filling inside the largest external contour via cv2.drawContours.
      - Stage C:  Safety fallback if foreground covers < 25% of image area -> cv2.grabCut with
                  a 15%-inset center bounding box (5 iterations) + fill largest contour.
    Preserves any genuine pre-existing transparent sections in the input RGBA image.
    """
    import cv2
    import numpy as np

    orig_rgba = img.convert("RGBA")
    orig_arr = np.asarray(orig_rgba)
    orig_transparent_mask = orig_arr[:, :, 3] < 15

    # Composite any existing transparency onto pure white so OpenCV sees a clean RGB image
    white_bg = Image.new("RGBA", orig_rgba.size, (255, 255, 255, 255))
    white_bg.alpha_composite(orig_rgba)
    rgb = np.asarray(white_bg.convert("RGB")).copy()
    h, w = rgb.shape[:2]

    color_info = detect_protected_packaging_colors(rgb, thresholds=thresholds, border_px=5)
    protected_colors = color_info["protected_colors"]
    has_protected = bool(protected_colors)

    stage_used = ""
    fallback_used = False
    manual_review_required = False
    fg_mask = np.zeros((h, w), dtype=bool)

    if has_studio_light_border(rgb, border_px=5, max_saturation=25, min_brightness=215.0, min_ratio=0.75):
        # Stage A: Flood-fill from all 4 corners (tighter tolerance for pale yellow protection)
        tol = 14 if color_info["yellow_detected"] else 18
        stage_used = f"Stage A (studio border cv2.floodFill tol={tol})"
        flood_mask = np.zeros((h + 2, w + 2), dtype=np.uint8)
        flags = 4 | (255 << 8) | cv2.FLOODFILL_MASK_ONLY | cv2.FLOODFILL_FIXED_RANGE
        lo_diff = (tol, tol, tol)
        up_diff = (tol, tol, tol)
        corners = [(0, 0), (w - 1, 0), (0, h - 1), (w - 1, h - 1)]
        for cx, cy in corners:
            if flood_mask[cy + 1, cx + 1] == 0:
                cv2.floodFill(rgb, flood_mask, (cx, cy), (0, 0, 0), lo_diff, up_diff, flags)

        bg_mask = flood_mask[1:-1, 1:-1] > 0
        fg_mask = ~bg_mask
    elif is_tightly_cropped_package(rgb, border_px=5, color_info=color_info):
        # Stage A2: Image is already tightly cropped edge-to-edge to the product carton/label
        stage_used = "Stage A2 (tightly-cropped package detected; kept intact)"
        fg_mask = np.ones((h, w), dtype=bool)
    else:
        # Stage B: AI Cutout (birefnet-general-lite) + protected colour reinforcement + contour fill
        stage_used = (
            "Stage B (rembg birefnet-general-lite + colour-protected contour fill)"
            if has_protected
            else "Stage B (rembg birefnet-general-lite + contour fill)"
        )
        global _REMBG_SESSION
        from rembg import new_session, remove as rembg_remove

        if _REMBG_SESSION is None:
            try:
                _REMBG_SESSION = new_session("birefnet-general-lite")
            except Exception:
                _REMBG_SESSION = new_session("birefnet-general")

        nobg_img = rembg_remove(orig_rgba, session=_REMBG_SESSION)
        if not isinstance(nobg_img, Image.Image):
            nobg_img = Image.open(io.BytesIO(nobg_img)).convert("RGBA")
        else:
            nobg_img = nobg_img.convert("RGBA")

        alpha = np.asarray(nobg_img)[:, :, 3]
        alpha_thresh = 15 if has_protected else 20
        bin_mask = np.where(alpha > alpha_thresh, 255, 0).astype(np.uint8)

        if has_protected:
            reinforced = _reinforce_protected_color_mask(bin_mask > 0, color_info, border_px=5)
            bin_mask = np.where(reinforced, 255, 0).astype(np.uint8)

        contours, _ = cv2.findContours(bin_mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        filled = bin_mask.copy()
        if contours:
            largest = max(contours, key=cv2.contourArea)
            cv2.drawContours(filled, [largest], -1, 255, thickness=cv2.FILLED)
        fg_mask = filled > 0

    # Stage C: Safety fallback if foreground covers < 25% of total image area
    fg_ratio = float(np.mean(fg_mask))
    same_color_bg_risk = (
        (color_info["yellow_detected"] and color_info["yellow_bg_detected"])
        or (color_info["green_detected"] and color_info["green_bg_detected"])
    )
    if (fg_ratio < 0.25 or (same_color_bg_risk and fg_ratio > 0.96)) and w >= 10 and h >= 10:
        fallback_used = True
        stage_used = f"Stage C (cv2.grabCut fallback; prior fg={fg_ratio * 100:.1f}%)"
        inset_x = int(round(w * 0.15))
        inset_y = int(round(h * 0.15))
        rect = (inset_x, inset_y, max(1, w - 2 * inset_x), max(1, h - 2 * inset_y))

        gc_mask = np.zeros((h, w), dtype=np.uint8)
        bgd_model = np.zeros((1, 65), dtype=np.float64)
        fgd_model = np.zeros((1, 65), dtype=np.float64)
        cv2.grabCut(rgb, gc_mask, rect, bgd_model, fgd_model, 5, cv2.GC_INIT_WITH_RECT)

        gc_fg = np.where(
            (gc_mask == cv2.GC_FGD) | (gc_mask == cv2.GC_PR_FGD),
            255,
            0,
        ).astype(np.uint8)
        contours, _ = cv2.findContours(gc_fg, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        filled = np.zeros((h, w), dtype=np.uint8)
        if contours:
            largest = max(contours, key=cv2.contourArea)
            cv2.drawContours(filled, [largest], -1, 255, thickness=cv2.FILLED)
        fg_mask = filled > 0

        post_ratio = float(np.mean(fg_mask))
        if post_ratio < 0.12 or (same_color_bg_risk and post_ratio > 0.95):
            manual_review_required = True

    # Preserve any genuine transparent sections already present in the input RGBA image
    if np.any(orig_transparent_mask):
        fg_mask = fg_mask & (~orig_transparent_mask)

    out_rgba = np.zeros((h, w, 4), dtype=np.uint8)
    out_rgba[fg_mask, :3] = rgb[fg_mask]
    out_rgba[fg_mask, 3] = 255

    final_ratio = round(float(np.mean(fg_mask)) * 100.0, 1)
    color_label = "+".join(protected_colors) if protected_colors else "none"
    summary_str = (
        f"{stage_used} | colors={color_label} | fg={final_ratio:.1f}%"
        + (" | fallback=yes" if fallback_used else "")
        + (" | MANUAL_REVIEW_FLAGGED" if manual_review_required else "")
    )
    meta = {
        "green_detected": color_info["green_detected"],
        "yellow_detected": color_info["yellow_detected"],
        "both_detected": color_info["both_detected"],
        "protected_colors": protected_colors,
        "green_bg_detected": color_info["green_bg_detected"],
        "yellow_bg_detected": color_info["yellow_bg_detected"],
        "protection_method": stage_used,
        "fallback_used": fallback_used,
        "manual_review_required": manual_review_required,
        "fg_percent": final_ratio,
        "summary": summary_str,
        "success": True,
    }
    return Image.fromarray(out_rgba, mode="RGBA"), meta


def remove_background_three_stage(img: Image.Image) -> Tuple[Image.Image, str]:
    """Backwards-compatible wrapper returning (processed_image, summary_string)."""
    nobg_img, meta = remove_background_with_metadata(img)
    return nobg_img, meta["summary"]


def process_and_upload_image(
    sb: Client,
    bucket: str,
    barcode: str,
    product_name: str,
    image_url: str,
    bg_meta_out: Optional[Dict[str, Any]] = None,
) -> Optional[str]:
    if not image_url:
        return None

    print(f"  Raw image URL: {image_url}")
    resp = requests.get(image_url, headers=HTTP_HEADERS, timeout=REQUEST_TIMEOUT)
    resp.raise_for_status()

    project_root = Path(__file__).resolve().parent
    raw_debug_path = project_root / f"debug_{barcode}_raw.png"
    cutout_debug_path = project_root / f"debug_{barcode}_cutout.png"

    img = Image.open(io.BytesIO(resp.content)).convert("RGBA")
    img.save(raw_debug_path, format="PNG")

    nobg_img, bg_meta = remove_background_with_metadata(img)
    if bg_meta_out is not None:
        bg_meta_out.update(bg_meta)
    print(
        f"  Packaging colour detection: green={bg_meta['green_detected']}, "
        f"yellow={bg_meta['yellow_detected']}, both={bg_meta['both_detected']}"
    )
    print(f"  Background removal: {bg_meta['summary']}")
    if bg_meta["manual_review_required"]:
        print(
            f"  [Manual Review Warning] Reliable foreground/background separation could not be "
            f"guaranteed for barcode {barcode} (same-colour background or low foreground); please review cutout."
        )
    nobg_img.save(cutout_debug_path, format="PNG")

    out_buf = io.BytesIO()
    nobg_img.save(out_buf, format="PNG")
    png_bytes = out_buf.getvalue()

    filename = f"{barcode}_{slugify(product_name)}_nobg.png"
    sb.storage.from_(bucket).upload(
        path=filename,
        file=png_bytes,
        file_options={"content-type": "image/png", "upsert": "true"},
    )
    public_url_res = sb.storage.from_(bucket).get_public_url(filename)
    if isinstance(public_url_res, dict):
        base_url = public_url_res.get("publicUrl") or public_url_res.get("public_url") or ""
    else:
        base_url = str(public_url_res or "")

    base_url = base_url.split("?")[0].strip()
    if not base_url:
        return None
    return f"{base_url}?v={int(time.time())}"


# ---------------------------------------------------------------------------
# Step 5: Supabase Database Insert / Update (Preserves Pricing & Inventory)
# ---------------------------------------------------------------------------
def extract_storage_object_path(image_link: Any, bucket: str) -> Optional[str]:
    """Extract the object path inside `bucket` from a Supabase Storage public URL or plain filename."""
    raw = str(image_link or "").strip()
    if not raw:
        return None
    clean = raw.split("?")[0].strip()
    if not clean.startswith(("http://", "https://")):
        return unquote(clean.lstrip("/")) or None

    parsed = urlparse(clean)
    path = parsed.path or ""
    encoded_bucket = quote(bucket, safe="")
    for marker in (
        f"/storage/v1/object/public/{encoded_bucket}/",
        f"/storage/v1/object/public/{bucket}/",
        f"/object/public/{encoded_bucket}/",
        f"/object/public/{bucket}/",
    ):
        idx = path.find(marker)
        if idx != -1:
            obj = unquote(path[idx + len(marker):]).lstrip("/")
            return obj or None
    return None


def find_existing_product_rows(sb: Client, table: str, barcode: str) -> List[Dict[str, Any]]:
    """Find ALL existing rows matching `"Bar Code" == barcode`, ordered by `"id"` ascending."""
    try:
        res = (
            sb.table(table)
            .select('id, "Bar Code", "Image Link", "Volume-Weight"')
            .eq("Bar Code", barcode)
            .order("id", desc=False)
            .execute()
        )
        if res.data:
            return list(res.data)
    except Exception:
        # Fallback if column is numeric and barcode has leading zeros
        if barcode.isdigit():
            res = (
                sb.table(table)
                .select('id, "Bar Code", "Image Link", "Volume-Weight"')
                .eq("Bar Code", int(barcode))
                .order("id", desc=False)
                .execute()
            )
            if res.data:
                return list(res.data)
    return []


def upsert_product_in_supabase(
    sb: Client,
    table: str,
    bucket: str,
    enriched: Dict[str, Any],
    image_public_url: Optional[str],
    price: Optional[float] = None,
    cost: Optional[float] = None,
    from_excel: bool = False,
) -> Tuple[str, Any, Dict[str, Any]]:
    barcode = enriched["barcode"]
    existing_rows = find_existing_product_rows(sb, table, barcode)
    notes: List[str] = []

    normalized_name = normalize_product_name(enriched.get("product_name"))
    verified_volume_weight = format_volume_weight(enriched.get("volume_weight"))

    row_payload: Dict[str, Any] = {
        "Bar Code": barcode,
        "Product Name": normalized_name,
        "Category": enriched["category"],
        "Country of Origin": enriched["origin"] or "Unknown",
        "Supplier": enriched["brand"] or "Unknown",
        "Ingredients": enriched["ingredients"] or None,
    }
    if image_public_url:
        row_payload["Image Link"] = image_public_url

    if existing_rows and existing_rows[0].get("id") is not None:
        primary_row = existing_rows[0]
        row_id = primary_row["id"]
        extra_rows = existing_rows[1:]

        # Delete any extra duplicate rows for this same barcode
        if extra_rows:
            extra_ids = [r["id"] for r in extra_rows if r.get("id") is not None]
            for dup_id in extra_ids:
                sb.table(table).delete().eq("id", dup_id).execute()
            print(f"  Removed {len(extra_ids)} duplicate row(s) for barcode {barcode}: {extra_ids}")

        # Delete old image(s) from Supabase Storage if a new image was uploaded with a different filename
        if image_public_url:
            new_obj_path = extract_storage_object_path(image_public_url, bucket)
            old_paths_to_remove: List[str] = []
            for r in existing_rows:
                old_obj = extract_storage_object_path(r.get("Image Link"), bucket)
                if old_obj and old_obj != new_obj_path and old_obj not in old_paths_to_remove:
                    old_paths_to_remove.append(old_obj)
            if old_paths_to_remove:
                try:
                    sb.storage.from_(bucket).remove(old_paths_to_remove)
                    print(f"  Removed replaced storage image(s): {old_paths_to_remove}")
                except Exception as rm_exc:
                    print(f"  [Storage Cleanup Warning] Could not delete old image(s) {old_paths_to_remove}: {rm_exc}")

        # Update the kept row in a single DB call.
        # Include Price/Cost ONLY when explicitly provided (preserving existing DB values if blank).
        # Include Volume-Weight ONLY when reliably verified (preserving existing DB value if unverified).
        # Never overwrite Items in Stock, Items Sold, or Special Price.
        update_payload = {k: v for k, v in row_payload.items() if k != "Bar Code"}
        price_cost_updated = False
        if price is not None:
            update_payload["Price"] = price
            price_cost_updated = True
        elif from_excel:
            notes.append("Price blank in Excel; preserved existing Supabase Price.")

        if cost is not None:
            update_payload["Cost"] = cost
            price_cost_updated = True
        elif from_excel:
            notes.append("Cost blank in Excel; preserved existing Supabase Cost.")

        existing_vw = str(primary_row.get("Volume-Weight") or "").strip()
        if verified_volume_weight:
            update_payload["Volume-Weight"] = verified_volume_weight
            volume_weight_action = "updated" if existing_vw else "added"
        else:
            volume_weight_action = "unverified"
            if existing_vw:
                notes.append(f"Volume-Weight could not be verified; preserved existing Supabase value '{existing_vw}'.")

        sb.table(table).update(update_payload).eq("id", row_id).execute()
        return (
            "updated",
            row_id,
            {
                "price_cost_updated": price_cost_updated,
                "volume_weight_action": volume_weight_action,
                "notes": notes,
            },
        )

    # New row insert: include Excel Price/Cost when supplied; follow NOT NULL default (0) if blank
    if from_excel and price is None:
        notes.append("Price blank in Excel for new product; defaulted to 0 (Supabase NOT NULL column).")
    if from_excel and cost is None:
        notes.append("Cost blank in Excel for new product; defaulted to 0 (Supabase NOT NULL column).")

    insert_payload = {
        **row_payload,
        "Volume-Weight": verified_volume_weight,  # None (NULL) when unverified; never '0' or placeholder
        "Price": price if price is not None else 0,
        "Cost": cost if cost is not None else 0,
        "Items in Stock": 0,
        "Items Sold": 0,
    }
    res = sb.table(table).insert(insert_payload).execute()
    inserted_id = res.data[0].get("id") if res.data else None
    price_cost_updated = (price is not None) or (cost is not None)
    volume_weight_action = "added" if verified_volume_weight else "unverified"
    return (
        "inserted",
        inserted_id,
        {
            "price_cost_updated": price_cost_updated,
            "volume_weight_action": volume_weight_action,
            "notes": notes,
        },
    )


# ---------------------------------------------------------------------------
# Excel Batch Processor (Sequential Row Processing, Conflict Detection & Log)
# ---------------------------------------------------------------------------
def _fmt_nis(val: Optional[float]) -> str:
    return f"{val:.2f} NIS" if val is not None else "(blank)"


def prepare_excel_rows(raw_rows: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """
    Parse, validate, and detect duplicate/conflicting barcodes across all Excel rows
    before making any database writes.
    """
    prepared: List[Dict[str, Any]] = []
    occurrences_by_barcode: Dict[str, List[Dict[str, Any]]] = {}

    for raw in raw_rows:
        excel_row = raw["excel_row"]
        raw_bc = raw["raw_barcode"]
        raw_price = raw["raw_price"]
        raw_cost = raw["raw_cost"]

        bc, bc_extract_err, review_flag = extract_excel_barcode(raw_bc)
        price_val, price_err = parse_excel_monetary_value(raw_price, "Price")
        cost_val, cost_err = parse_excel_monetary_value(raw_cost, "Cost")

        entry: Dict[str, Any] = {
            "excel_row": excel_row,
            "barcode": bc,
            "raw_barcode": "" if raw_bc is None else str(raw_bc),
            "price": price_val,
            "cost": cost_val,
            "review_flags": [review_flag] if review_flag else [],
            "action_kind": "process",
            "error": None,
        }

        if not bc and not bc_extract_err:
            entry["action_kind"] = "skip_empty"
            entry["error"] = "Empty barcode row skipped."
        elif bc_extract_err:
            entry["action_kind"] = "invalid_barcode"
            entry["error"] = bc_extract_err
        else:
            is_valid, valid_err = validate_barcode(bc)
            if not is_valid:
                entry["action_kind"] = "invalid_barcode"
                entry["error"] = valid_err
            elif price_err or cost_err:
                entry["action_kind"] = "invalid_pricing"
                entry["error"] = "; ".join(err for err in (price_err, cost_err) if err)
            else:
                occurrences_by_barcode.setdefault(bc, []).append(entry)

        prepared.append(entry)

    # Detect duplicate barcodes and flag any Price/Cost conflicts
    for bc, group in occurrences_by_barcode.items():
        if len(group) <= 1:
            continue
        unique_pricing = {(item["price"], item["cost"]) for item in group}
        row_nums = [item["excel_row"] for item in group]
        if len(unique_pricing) > 1:
            conflict_desc = ", ".join(
                f"row {it['excel_row']} (Price={_fmt_nis(it['price'])}, Cost={_fmt_nis(it['cost'])})"
                for it in group
            )
            msg = (
                f"Conflicting Price/Cost values for duplicate barcode '{bc}' across rows {row_nums}: "
                f"{conflict_desc}. Flagged for review; not overwritten."
            )
            for item in group:
                item["action_kind"] = "conflict"
                item["error"] = msg
        else:
            first_row = group[0]["excel_row"]
            for dup_item in group[1:]:
                dup_item["action_kind"] = "duplicate_identical"
                dup_item["error"] = (
                    f"Duplicate barcode '{bc}' with identical Price/Cost already present at row {first_row}; skipped."
                )

    return prepared


def run_excel_pipeline(
    sb: Client,
    cfg: Dict[str, str],
    excel_path: Path,
    sheet_selector: Optional[str] = None,
    log_dir: Optional[Path] = None,
    rate_limit_sec: float = 1.0,
) -> Dict[str, Any]:
    """Process an uploaded Excel (.xlsx/.xls) workbook sequentially, row by row."""
    start_time = time.time()
    sheet_name, raw_rows = load_rows_from_excel(excel_path, sheet_selector)
    prepared_rows = prepare_excel_rows(raw_rows)
    total_rows = len(prepared_rows)

    summary: Dict[str, Any] = {
        "source_file": str(excel_path),
        "worksheet": sheet_name,
        "total_excel_rows": total_rows,
        "total_barcodes_processed": 0,
        "new_products_added": 0,
        "existing_products_updated": 0,
        "price_and_cost_updates": 0,
        "volume_weight_identified": 0,
        "volume_weight_added": 0,
        "volume_weight_updated": 0,
        "volume_weight_unverified": 0,
        "invalid_barcodes": 0,
        "duplicate_or_conflicting_barcodes": 0,
        "skipped_rows": 0,
        "failed_database_operations": 0,
        "other_failed_rows": 0,
        "processing_time_seconds": 0.0,
    }

    row_logs: List[Dict[str, Any]] = []
    failed_records: List[Dict[str, Any]] = []

    print(f"Starting Excel enrichment pipeline: {excel_path.name} (worksheet: '{sheet_name}')")
    print(f"Total Excel rows identified: {total_rows}")
    print(f"Target table: \"{cfg['SUPABASE_PRODUCTS_TABLE']}\" | Storage bucket: \"{cfg['SUPABASE_STORAGE_BUCKET']}\"")
    print("-" * 78)

    for idx, item in enumerate(prepared_rows, start=1):
        excel_row = item["excel_row"]
        barcode = item["barcode"]
        price_val = item["price"]
        cost_val = item["cost"]
        kind = item["action_kind"]

        row_record: Dict[str, Any] = {
            "row_index": idx,
            "excel_row": excel_row,
            "barcode": barcode or item["raw_barcode"],
            "product_name": None,
            "volume_weight": None,
            "volume_weight_source": None,
            "volume_weight_status": "not_attempted",
            "price": price_val,
            "cost": cost_val,
            "status": None,
            "supabase_status": "not_attempted",
            "supabase_row_id": None,
            "review_flags": list(item["review_flags"]),
            "error": item["error"],
        }

        header_line = (
            f"[{idx}/{total_rows}] Excel Row {excel_row} | Barcode: {barcode or '(empty)'} | "
            f"Price: {_fmt_nis(price_val)} | Cost: {_fmt_nis(cost_val)}"
        )
        print(header_line)
        for flag in item["review_flags"]:
            print(f"  [Review Flag] {flag}")

        if kind == "skip_empty":
            summary["skipped_rows"] += 1
            row_record["status"] = "skipped"
            print("  Status: SKIPPED (empty barcode row) | Supabase: skipped")
            row_logs.append(row_record)
            continue

        if kind == "invalid_barcode":
            summary["invalid_barcodes"] += 1
            row_record["status"] = "invalid_barcode"
            print(f"  Status: INVALID BARCODE | Supabase: not attempted | Error: {item['error']}")
            row_logs.append(row_record)
            failed_records.append(row_record)
            continue

        if kind == "invalid_pricing":
            summary["other_failed_rows"] += 1
            row_record["status"] = "invalid_pricing"
            print(f"  Status: INVALID PRICE/COST | Supabase: not attempted | Error: {item['error']}")
            row_logs.append(row_record)
            failed_records.append(row_record)
            continue

        if kind in ("conflict", "duplicate_identical"):
            summary["duplicate_or_conflicting_barcodes"] += 1
            row_record["status"] = kind
            label = "CONFLICT (NOT SAVED)" if kind == "conflict" else "DUPLICATE (SKIPPED)"
            print(f"  Status: {label} | Supabase: not attempted | Note: {item['error']}")
            row_logs.append(row_record)
            if kind == "conflict":
                failed_records.append(row_record)
            continue

        # Process valid, non-conflicting barcode through existing enrichment & image pipeline
        try:
            enriched = enrich_barcode_metadata(barcode, cfg["OPENAI_API_KEY"])
            row_record["product_name"] = enriched["product_name"]
            vw_val = enriched.get("volume_weight")
            vw_src = enriched.get("volume_weight_source")
            row_record["volume_weight"] = vw_val
            row_record["volume_weight_source"] = vw_src
            row_record["volume_weight_status"] = "verified" if vw_val else "unverified"
            print(
                f"  Product: {enriched['product_name']} | Brand: {enriched['brand'] or '—'} | "
                f"Origin: {enriched['origin'] or '—'} | Category: {enriched['category']}"
            )
            if vw_val:
                print(f"  Volume-Weight: {vw_val} (source: {vw_src or 'Verified'}, status: verified)")
            else:
                print(
                    f"  [Volume-Weight Warning] Could not verify product contents size for barcode {barcode}; "
                    "continuing without overwriting."
                )

            public_image_url: Optional[str] = None
            bg_meta: Dict[str, Any] = {}
            if enriched.get("image_url"):
                try:
                    public_image_url = process_and_upload_image(
                        sb=sb,
                        bucket=cfg["SUPABASE_STORAGE_BUCKET"],
                        barcode=barcode,
                        product_name=enriched["product_name"],
                        image_url=enriched["image_url"],
                        bg_meta_out=bg_meta,
                    )
                    if bg_meta:
                        row_record["image_background_removal"] = bg_meta
                        if bg_meta.get("manual_review_required"):
                            row_record["review_flags"].append(
                                "Image background removal flagged for manual review (same-colour background or low foreground)."
                            )
                    print(f"  Image uploaded: {public_image_url}")
                except Exception as img_exc:
                    print(f"  [Image Warning] Background removal/upload failed for {barcode}: {img_exc}")
                    public_image_url = None
            else:
                print("  [Image Notice] No product image found; saving metadata without image.")
        except Exception as exc:
            summary["other_failed_rows"] += 1
            row_record["status"] = "enrichment_failed"
            row_record["error"] = str(exc)
            print(f"  Status: FAILED (enrichment) | Supabase: not attempted | Error: {exc}")
            row_logs.append(row_record)
            failed_records.append(row_record)
            if idx < total_rows and rate_limit_sec > 0:
                time.sleep(rate_limit_sec)
            continue

        # Save to Supabase (only report success after DB operation succeeds)
        try:
            action, row_id, details = upsert_product_in_supabase(
                sb=sb,
                table=cfg["SUPABASE_PRODUCTS_TABLE"],
                bucket=cfg["SUPABASE_STORAGE_BUCKET"],
                enriched=enriched,
                image_public_url=public_image_url,
                price=price_val,
                cost=cost_val,
                from_excel=True,
            )
            row_record["supabase_status"] = action
            row_record["supabase_row_id"] = row_id
            for note in details.get("notes", []):
                row_record["review_flags"].append(note)
                print(f"  [Review Notice] {note}")

            summary["total_barcodes_processed"] += 1
            if action == "inserted":
                summary["new_products_added"] += 1
            elif action == "updated":
                summary["existing_products_updated"] += 1
            if details.get("price_cost_updated"):
                summary["price_and_cost_updates"] += 1

            vw_action = details.get("volume_weight_action", "unverified")
            if enriched.get("volume_weight"):
                summary["volume_weight_identified"] += 1
            if vw_action == "added":
                summary["volume_weight_added"] += 1
            elif vw_action == "updated":
                summary["volume_weight_updated"] += 1
            else:
                summary["volume_weight_unverified"] += 1

            row_record["status"] = "succeeded" if public_image_url else "succeeded_no_image"
            print(
                f"  Status: SUCCESS ({row_record['status']}) | "
                f"Supabase: {action} (id={row_id}) | Volume-Weight: {vw_action}"
            )
            row_logs.append(row_record)

        except Exception as db_exc:
            summary["failed_database_operations"] += 1
            row_record["status"] = "database_failed"
            row_record["supabase_status"] = "failed"
            row_record["error"] = f"Supabase error: {db_exc}"
            print(f"  Status: FAILED (database) | Supabase: FAILED | Error: {db_exc}")
            row_logs.append(row_record)
            failed_records.append(row_record)

        if idx < total_rows and rate_limit_sec > 0:
            time.sleep(rate_limit_sec)

    elapsed = round(time.time() - start_time, 2)
    summary["processing_time_seconds"] = elapsed

    # Write processing log (no credentials or API keys)
    out_dir = log_dir if log_dir is not None else Path(__file__).resolve().parent
    timestamp = datetime.datetime.now().strftime("%Y%m%d_%H%M%S")
    log_path = out_dir / f"pipeline_log_{timestamp}.json"
    log_payload = {
        "generated_at": datetime.datetime.now().isoformat(timespec="seconds"),
        "summary": summary,
        "failed_records": failed_records,
        "rows": row_logs,
    }
    log_path.write_text(json.dumps(log_payload, indent=2, ensure_ascii=False), encoding="utf-8")

    print("\n" + "=" * 78)
    print("EXCEL PIPELINE PROCESSING SUMMARY")
    print("=" * 78)
    print(f"Source Excel file:                 {excel_path.name} (sheet: '{sheet_name}')")
    print(f"Total Excel rows identified:       {summary['total_excel_rows']}")
    print(f"Total barcodes processed:          {summary['total_barcodes_processed']}")
    print(f"Total new products added:          {summary['new_products_added']}")
    print(f"Total existing products updated:   {summary['existing_products_updated']}")
    print(f"Total Price and Cost updates:      {summary['price_and_cost_updates']}")
    print(f"Total Volume-Weight identified:    {summary['volume_weight_identified']}")
    print(f"Total Volume-Weight added:         {summary['volume_weight_added']}")
    print(f"Total Volume-Weight updated:       {summary['volume_weight_updated']}")
    print(f"Total Volume-Weight unverified:    {summary['volume_weight_unverified']}")
    print(f"Total invalid barcodes:            {summary['invalid_barcodes']}")
    print(f"Total duplicate/conflicting rows:  {summary['duplicate_or_conflicting_barcodes']}")
    print(f"Total skipped rows:                {summary['skipped_rows']}")
    print(f"Total failed database operations:  {summary['failed_database_operations']}")
    if summary["other_failed_rows"]:
        print(f"Total other failed rows:           {summary['other_failed_rows']}")
    print(f"Total processing time:             {elapsed:.2f}s")
    print(f"Processing log saved to:           {log_path}")

    return {"summary": summary, "failed_records": failed_records, "rows": row_logs, "log_path": str(log_path)}


# ---------------------------------------------------------------------------
# Main Batch Runner
# ---------------------------------------------------------------------------
def main() -> None:
    try:
        cfg = get_config()
    except Exception as exc:
        print(f"Configuration error: {exc}", file=sys.stderr)
        sys.exit(1)

    try:
        source = collect_input_source(sys.argv)
    except Exception as exc:
        print(f"Input error: {exc}", file=sys.stderr)
        sys.exit(1)

    sb = create_client(cfg["SUPABASE_URL"], cfg["SUPABASE_SERVICE_ROLE_KEY"])

    if source["mode"] == "excel":
        try:
            run_excel_pipeline(
                sb=sb,
                cfg=cfg,
                excel_path=source["path"],
                sheet_selector=source.get("sheet"),
            )
        except Exception as exc:
            print(f"Excel processing error: {exc}", file=sys.stderr)
            sys.exit(1)
        return

    barcodes: List[str] = source["barcodes"]
    if not barcodes:
        print("No barcodes provided. Exiting.")
        return

    succeeded: List[str] = []
    partial_no_image: List[str] = []
    failed: List[Tuple[str, str]] = []
    vw_stats = {"identified": 0, "added": 0, "updated": 0, "unverified": 0}

    print(f"Starting enrichment pipeline for {len(barcodes)} barcode(s)...")
    print(f"Target table: \"{cfg['SUPABASE_PRODUCTS_TABLE']}\" | Storage bucket: \"{cfg['SUPABASE_STORAGE_BUCKET']}\"")
    print("-" * 70)

    for idx, barcode in enumerate(barcodes, start=1):
        print(f"[{idx}/{len(barcodes)}] Processing barcode: {barcode}")
        try:
            enriched = enrich_barcode_metadata(barcode, cfg["OPENAI_API_KEY"])
            vw_val = enriched.get("volume_weight")
            vw_src = enriched.get("volume_weight_source")
            print(
                f"  Found: {enriched['product_name']} | Brand: {enriched['brand'] or '—'} | "
                f"Origin: {enriched['origin'] or '—'} | Category: {enriched['category']}"
            )
            if vw_val:
                print(f"  Volume-Weight: {vw_val} (source: {vw_src or 'Verified'}, status: verified)")
            else:
                print(
                    f"  [Volume-Weight Warning] Could not verify product contents size for barcode {barcode}; "
                    "continuing without overwriting."
                )

            public_image_url: Optional[str] = None
            if enriched.get("image_url"):
                try:
                    public_image_url = process_and_upload_image(
                        sb=sb,
                        bucket=cfg["SUPABASE_STORAGE_BUCKET"],
                        barcode=barcode,
                        product_name=enriched["product_name"],
                        image_url=enriched["image_url"],
                    )
                    print(f"  Image uploaded: {public_image_url}")
                except Exception as img_exc:
                    print(f"  [Image Warning] Background removal/upload failed for {barcode}: {img_exc}")
                    public_image_url = None
            else:
                print("  [Image Notice] No product image found; saving metadata without image.")

            action, row_id, details = upsert_product_in_supabase(
                sb=sb,
                table=cfg["SUPABASE_PRODUCTS_TABLE"],
                bucket=cfg["SUPABASE_STORAGE_BUCKET"],
                enriched=enriched,
                image_public_url=public_image_url,
            )
            vw_action = details.get("volume_weight_action", "unverified")
            if vw_val:
                vw_stats["identified"] += 1
            if vw_action in ("added", "updated", "unverified"):
                vw_stats[vw_action] += 1
            for note in details.get("notes", []):
                print(f"  [Review Notice] {note}")
            print(f"  Supabase {action} (id={row_id}) | Volume-Weight: {vw_action}")

            if public_image_url:
                succeeded.append(barcode)
            else:
                partial_no_image.append(barcode)

        except Exception as exc:
            print(f"  [ERROR] Failed for barcode {barcode}: {exc}")
            failed.append((barcode, str(exc)))

        if idx < len(barcodes):
            time.sleep(1)

    print("\n" + "=" * 70)
    print("PIPELINE SUMMARY")
    print("=" * 70)
    print(f"Succeeded (with image):        {len(succeeded)} -> {succeeded}")
    print(f"Partial (no image):            {len(partial_no_image)} -> {partial_no_image}")
    print(f"Volume-Weight identified:      {vw_stats['identified']}")
    print(f"Volume-Weight added:           {vw_stats['added']}")
    print(f"Volume-Weight updated:         {vw_stats['updated']}")
    print(f"Volume-Weight unverified:      {vw_stats['unverified']}")
    print(f"Failed:                        {len(failed)}")
    for bc, reason in failed:
        print(f"  - {bc}: {reason}")


if __name__ == "__main__":
    main()
