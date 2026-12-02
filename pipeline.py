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
  python pipeline.py 3017620422003 5449000000996
  python pipeline.py barcodes.json
  python pipeline.py   (interactive prompt)
"""

import io
import json
import os
import re
import sys
import time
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
# Barcode Input Parsing (CLI args, JSON file, or Interactive Prompt)
# ---------------------------------------------------------------------------
def clean_barcode(raw: Any) -> str:
    """Preserve barcode as string (including leading zeros), stripping spaces/hyphens."""
    if raw is None:
        return ""
    s = re.sub(r"[\s\-]+", "", str(raw).strip())
    return s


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


def collect_input_barcodes(argv: List[str]) -> List[str]:
    if len(argv) > 1:
        args = argv[1:]
        if len(args) == 1 and args[0].lower().endswith(".json"):
            json_path = Path(args[0])
            if not json_path.is_file():
                raise FileNotFoundError(f"JSON barcode file not found: {json_path}")
            return load_barcodes_from_json(json_path)

        barcodes: List[str] = []
        for arg in args:
            p = Path(arg)
            if arg.lower().endswith(".json") and p.is_file():
                barcodes.extend(load_barcodes_from_json(p))
            else:
                barcodes.extend(parse_barcodes_from_text(arg))
        return list(dict.fromkeys(barcodes))

    raw_input = input("Enter a barcode or list of barcodes (separated by spaces or commas): ")
    return parse_barcodes_from_text(raw_input)


# ---------------------------------------------------------------------------
# Helpers: Slugify, Origin Cleaning & Category Normalization
# ---------------------------------------------------------------------------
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

        return {
            "product_name": product_name,
            "brand": brand,
            "origin": origin,
            "ingredients": ingredients,
            "categories_raw": categories_raw,
            "image_url": image_url,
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
) -> Dict[str, str]:
    """Use OpenAI gpt-4o-mini (JSON output) to normalize fields and map category strictly."""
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
        },
        "web_search_snippets": ddg_snippets[:5],
        "allowed_categories": ALLOWED_CATEGORIES,
    }

    system_msg = (
        "You are a grocery product data normalizer. Given Open Food Facts data and/or web search snippets "
        "for a food barcode, return a strict JSON object with keys: "
        '"product_name", "brand", "origin", "ingredients", "category". '
        "Rules:\n"
        f'- "category" MUST be an EXACT match from this list: {json.dumps(ALLOWED_CATEGORIES)}. '
        f'If uncertain, use "{DEFAULT_CATEGORY}".\n'
        '- "origin" must be the country where the product is produced/originates (plain country name, no notes).\n'
        '- "ingredients" must be a clean comma-separated English string (or "" if unavailable).\n'
        '- Do not invent facts that are not supported by the input data.'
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
        return {
            "product_name": str(parsed.get("product_name") or "").strip(),
            "brand": str(parsed.get("brand") or "").strip(),
            "origin": clean_origin_country(str(parsed.get("origin") or "")),
            "ingredients": clean_ingredients(str(parsed.get("ingredients") or "")),
            "category": category,
        }
    except Exception as exc:
        print(f"  [OpenAI Warning] {barcode}: {exc} — falling back to default category '{DEFAULT_CATEGORY}'.")
        return {}


def enrich_barcode_metadata(barcode: str, openai_api_key: str) -> Dict[str, str]:
    off_data = query_open_food_facts(barcode)

    product_name = off_data.get("product_name", "")
    brand = off_data.get("brand", "")
    origin = off_data.get("origin", "")
    ingredients = off_data.get("ingredients", "")
    image_url = off_data.get("image_url", "")

    ddg_snippets: List[Dict[str, str]] = []
    if not (product_name and brand and origin and ingredients):
        ddg_snippets = query_duckduckgo_text(barcode, known_name=product_name)
        # Lightweight heuristic extraction if OpenAI is not configured
        if not product_name and ddg_snippets:
            first_title = ddg_snippets[0].get("title", "")
            product_name = re.split(r"\s*[\-|•|]\s*", first_title)[0].strip()

    category = infer_category_from_keywords(product_name, off_data.get("categories_raw", ""), ingredients)
    if openai_api_key:
        ai_data = normalize_with_openai(barcode, off_data, ddg_snippets, openai_api_key)
        if ai_data:
            product_name = ai_data.get("product_name") or product_name
            brand = ai_data.get("brand") or brand
            origin = ai_data.get("origin") or origin
            ingredients = ai_data.get("ingredients") or ingredients
            category = ai_data.get("category") if ai_data.get("category") in ALLOWED_CATEGORIES else category

    if not product_name:
        raise ValueError(f"Could not find product information for barcode {barcode} via Open Food Facts or web search.")

    if not image_url:
        image_url = query_duckduckgo_image(barcode, product_name=product_name, brand=brand)

    return {
        "barcode": barcode,
        "product_name": product_name,
        "brand": brand,
        "origin": origin,
        "ingredients": ingredients,
        "category": category if category in ALLOWED_CATEGORIES else DEFAULT_CATEGORY,
        "image_url": image_url,
    }


# ---------------------------------------------------------------------------
# Step 4: Image Download, Background Removal & Supabase Storage Upload
# ---------------------------------------------------------------------------
def has_clean_white_border(
    img: Image.Image,
    border_px: int = 4,
    white_threshold: int = 235,
    min_ratio: float = 0.80,
) -> bool:
    """Return True if at least `min_ratio` of the outer `border_px` border is near-white."""
    import numpy as np

    arr = np.asarray(img.convert("RGBA"))
    h, w = arr.shape[:2]
    if h == 0 or w == 0:
        return False

    b = max(1, min(border_px, h // 2, w // 2))
    border_mask = np.zeros((h, w), dtype=bool)
    border_mask[:b, :] = True
    border_mask[-b:, :] = True
    border_mask[:, :b] = True
    border_mask[:, -b:] = True

    border_rgb = arr[border_mask, :3]
    is_white = (
        (border_rgb[:, 0] > white_threshold)
        & (border_rgb[:, 1] > white_threshold)
        & (border_rgb[:, 2] > white_threshold)
    )
    return float(np.mean(is_white)) >= min_ratio


def remove_white_background_flood_fill(
    img: Image.Image,
    tolerance: float = 30.0,
    border_px: int = 4,
    white_threshold: int = 235,
) -> Image.Image:
    """
    Remove a uniform white/near-white exterior studio background by flood-filling
    from all four corners and edge midpoints, preserving 100% of interior pixels
    (including green packaging, logos, and white text), then applying a 1-pixel
    edge anti-alias/feather on the outer foreground boundary.
    """
    import numpy as np
    from scipy import ndimage

    rgba = np.asarray(img.convert("RGBA")).copy()
    h, w = rgba.shape[:2]
    rgb = rgba[:, :, :3].astype(np.float32)

    # Estimate reference background white from the near-white outer border pixels
    b = max(1, min(border_px, h // 2, w // 2))
    border_mask = np.zeros((h, w), dtype=bool)
    border_mask[:b, :] = True
    border_mask[-b:, :] = True
    border_mask[:, :b] = True
    border_mask[:, -b:] = True

    border_rgb = rgb[border_mask]
    white_border = border_rgb[
        (border_rgb[:, 0] > white_threshold)
        & (border_rgb[:, 1] > white_threshold)
        & (border_rgb[:, 2] > white_threshold)
    ]
    ref_color = (
        np.median(white_border, axis=0)
        if len(white_border) > 0
        else np.array([255.0, 255.0, 255.0], dtype=np.float32)
    )

    # 4-connected flood-fill from all 4 corners and 4 edge midpoints within color distance tolerance
    dist = np.linalg.norm(rgb - ref_color, axis=2)
    candidate_bg = dist <= tolerance
    labeled, _ = ndimage.label(candidate_bg)  # 4-connected by default

    seeds = [
        (0, 0),
        (0, w - 1),
        (h - 1, 0),
        (h - 1, w - 1),
        (0, w // 2),
        (h - 1, w // 2),
        (h // 2, 0),
        (h // 2, w - 1),
    ]
    seed_labels = {int(labeled[y, x]) for (y, x) in seeds if labeled[y, x] > 0}
    if not seed_labels:
        return img.convert("RGBA")

    bg_mask = np.isin(labeled, list(seed_labels))
    fg_mask = ~bg_mask

    # Set matched exterior background pixels to fully transparent (0, 0, 0, 0)
    rgba[bg_mask] = (0, 0, 0, 0)

    # Apply a 1-pixel edge anti-alias/feather ONLY on foreground pixels bordering the background
    bg_dilated = ndimage.binary_dilation(bg_mask, structure=np.ones((3, 3), dtype=bool))
    edge_ring = fg_mask & bg_dilated
    if np.any(edge_ring):
        soft_alpha = ndimage.gaussian_filter(fg_mask.astype(np.float32), sigma=0.7)
        feathered = np.clip(np.rint(soft_alpha * 255.0), 0, 255).astype(np.uint8)
        rgba[edge_ring, 3] = feathered[edge_ring]

    return Image.fromarray(rgba, mode="RGBA")


def remove_background_smart(img: Image.Image) -> Image.Image:
    """
    1. If the outer 4px border is >=80% near-white (R,G,B > 235), flood-fill from
       corners & edge midpoints (tolerance=30) + 1px edge feather so green packaging
       and interior pixels stay 100% solid.
    2. Otherwise, use rembg ("birefnet-general-lite", fallback "birefnet-general"),
       harden alpha > 25 to 255, and fill enclosed interior transparent holes while
       restoring original RGB pixels inside filled holes.
    """
    import numpy as np
    from scipy import ndimage

    orig_rgba = img.convert("RGBA")

    if has_clean_white_border(orig_rgba, border_px=4, white_threshold=235, min_ratio=0.80):
        return remove_white_background_flood_fill(orig_rgba, tolerance=30.0)

    # Non-white background: lazy-load and reuse a single birefnet rembg session across the batch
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

    # Harden alpha > 25 to 255 and fill enclosed interior holes so green patches are never punched out
    alpha = np.asarray(nobg_img)[:, :, 3]
    hard_mask = alpha > 25
    filled_mask = ndimage.binary_fill_holes(hard_mask)

    out_rgba = np.asarray(orig_rgba).copy()
    out_rgba[~filled_mask] = (0, 0, 0, 0)
    out_rgba[filled_mask, 3] = 255
    return Image.fromarray(out_rgba, mode="RGBA")


def process_and_upload_image(
    sb: Client,
    bucket: str,
    barcode: str,
    product_name: str,
    image_url: str,
) -> Optional[str]:
    if not image_url:
        return None

    resp = requests.get(image_url, headers=HTTP_HEADERS, timeout=REQUEST_TIMEOUT)
    resp.raise_for_status()

    img = Image.open(io.BytesIO(resp.content)).convert("RGBA")
    nobg_img = remove_background_smart(img)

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
            .select('id, "Bar Code", "Image Link"')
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
                .select('id, "Bar Code", "Image Link"')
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
    enriched: Dict[str, str],
    image_public_url: Optional[str],
) -> Tuple[str, Any]:
    barcode = enriched["barcode"]
    existing_rows = find_existing_product_rows(sb, table, barcode)

    # Strictly map only enrichment fields — NEVER overwrite Price, Cost, Items in Stock, Items Sold, or Special Price
    row_payload: Dict[str, Any] = {
        "Bar Code": barcode,
        "Product Name": enriched["product_name"],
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

        # Update the kept row while preserving Price, Cost, Items in Stock, Items Sold, and Special Price
        update_payload = {k: v for k, v in row_payload.items() if k != "Bar Code"}
        sb.table(table).update(update_payload).eq("id", row_id).execute()
        return ("updated", row_id)

    # New row insert: supply NOT NULL defaults (0) for pricing & inventory columns
    insert_payload = {
        **row_payload,
        "Price": 0,
        "Cost": 0,
        "Items in Stock": 0,
        "Items Sold": 0,
    }
    res = sb.table(table).insert(insert_payload).execute()
    inserted_id = res.data[0].get("id") if res.data else None
    return ("inserted", inserted_id)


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
        barcodes = collect_input_barcodes(sys.argv)
    except Exception as exc:
        print(f"Input error: {exc}", file=sys.stderr)
        sys.exit(1)

    if not barcodes:
        print("No barcodes provided. Exiting.")
        return

    sb = create_client(cfg["SUPABASE_URL"], cfg["SUPABASE_SERVICE_ROLE_KEY"])

    succeeded: List[str] = []
    partial_no_image: List[str] = []
    failed: List[Tuple[str, str]] = []

    print(f"Starting enrichment pipeline for {len(barcodes)} barcode(s)...")
    print(f"Target table: \"{cfg['SUPABASE_PRODUCTS_TABLE']}\" | Storage bucket: \"{cfg['SUPABASE_STORAGE_BUCKET']}\"")
    print("-" * 70)

    for idx, barcode in enumerate(barcodes, start=1):
        print(f"[{idx}/{len(barcodes)}] Processing barcode: {barcode}")
        try:
            enriched = enrich_barcode_metadata(barcode, cfg["OPENAI_API_KEY"])
            print(
                f"  Found: {enriched['product_name']} | Brand: {enriched['brand'] or '—'} | "
                f"Origin: {enriched['origin'] or '—'} | Category: {enriched['category']}"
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

            action, row_id = upsert_product_in_supabase(
                sb=sb,
                table=cfg["SUPABASE_PRODUCTS_TABLE"],
                bucket=cfg["SUPABASE_STORAGE_BUCKET"],
                enriched=enriched,
                image_public_url=public_image_url,
            )
            print(f"  Supabase {action} (id={row_id})")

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
    print(f"Succeeded (with image):  {len(succeeded)} -> {succeeded}")
    print(f"Partial (no image):      {len(partial_no_image)} -> {partial_no_image}")
    print(f"Failed:                  {len(failed)}")
    for bc, reason in failed:
        print(f"  - {bc}: {reason}")


if __name__ == "__main__":
    main()
