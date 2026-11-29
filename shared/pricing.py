"""Authoritative catalog and server-side cost estimator for Kagazline Press."""

from typing import Any, Dict

MATERIALS: Dict[str, Dict[str, Any]] = {
    "maplitho_75": {
        "id": "maplitho_75",
        "name": "Standard 75 GSM Maplitho",
        "gsm": "75 GSM",
        "tag": "Everyday documents & notes",
        "addon_per_sheet": 0.00,
    },
    "bond_100": {
        "id": "bond_100",
        "name": "Executive 100 GSM Bond",
        "gsm": "100 GSM",
        "tag": "Crisp office reports & proposals",
        "addon_per_sheet": 0.80,
    },
    "ivory_120": {
        "id": "ivory_120",
        "name": "Premium Textured Ivory 120 GSM",
        "gsm": "120 GSM",
        "tag": "Certificates, resumes & menus",
        "addon_per_sheet": 1.60,
    },
    "glossy_130": {
        "id": "glossy_130",
        "name": "Glossy Art Paper 130 GSM",
        "gsm": "130 GSM",
        "tag": "Vibrant brochures & flyers",
        "addon_per_sheet": 2.20,
    },
    "matte_250": {
        "id": "matte_250",
        "name": "Heavy Matte Cardstock 250 GSM",
        "gsm": "250 GSM",
        "tag": "Covers, cards & posters",
        "addon_per_sheet": 3.80,
    },
}

SIZES: Dict[str, Dict[str, Any]] = {
    "a4": {
        "id": "a4",
        "name": "A4 (210 × 297 mm)",
        "tag": "Standard documents",
        "multiplier": 1.00,
    },
    "a5": {
        "id": "a5",
        "name": "A5 (148 × 210 mm)",
        "tag": "Handbooks & flyers",
        "multiplier": 0.75,
    },
    "letter": {
        "id": "letter",
        "name": "Letter (8.5 × 11 in)",
        "tag": "US office format",
        "multiplier": 1.00,
    },
    "legal": {
        "id": "legal",
        "name": "Legal (8.5 × 14 in)",
        "tag": "Contracts & deeds",
        "multiplier": 1.20,
    },
    "a3": {
        "id": "a3",
        "name": "A3 (297 × 420 mm)",
        "tag": "Large prints & spreads",
        "multiplier": 1.90,
    },
}

BINDINGS: Dict[str, Dict[str, Any]] = {
    "loose": {
        "id": "loose",
        "name": "No Binding (Loose Sheets)",
        "tag": "Clean trimmed stack",
        "fee": 0.00,
    },
    "staple": {
        "id": "staple",
        "name": "Corner / Side Staple",
        "tag": "Quick packets",
        "fee": 15.00,
    },
    "saddle_stitch": {
        "id": "saddle_stitch",
        "name": "Saddle Stitch Booklet",
        "tag": "Folded brochures & manuals",
        "fee": 35.00,
    },
    "spiral": {
        "id": "spiral",
        "name": "Spiral Coil Binding",
        "tag": "Lay-flat study material",
        "fee": 45.00,
    },
    "wiro": {
        "id": "wiro",
        "name": "Twin-Loop Wiro Metal",
        "tag": "Executive presentations",
        "fee": 75.00,
    },
    "perfect_softcover": {
        "id": "perfect_softcover",
        "name": "Softcover Perfect Binding",
        "tag": "Book-style glued spine",
        "fee": 140.00,
    },
    "hardcover": {
        "id": "hardcover",
        "name": "Hardcover Case Binding",
        "tag": "Thesis & archival volumes",
        "fee": 320.00,
    },
}

COLOR_MODES: Dict[str, Dict[str, Any]] = {
    "bw": {"id": "bw", "name": "Black & White (Laser)", "base_rate": 1.50},
    "color": {"id": "color", "name": "Full CMYK Color", "base_rate": 6.00},
}

PRINT_SIDES: Dict[str, Dict[str, Any]] = {
    "single": {"id": "single", "name": "Single-Sided", "multiplier": 1.00},
    "double": {"id": "double", "name": "Double-Sided (Duplex)", "multiplier": 1.65},
}

PRODUCT_TYPES: Dict[str, Dict[str, Any]] = {
    "sheets": {
        "id": "sheets",
        "name": "Sheets / Loose Documents",
        "tag": "Notes, forms, contracts & handouts",
        "image": "/assets/img/format-sheets.webp",
        "from_rate": "₹1.50 / sheet",
        "highlights": ["75–120 GSM Paper", "Loose / Stapled / Spiral", "A4, A5, Legal & A3"],
        "sheet_label": "Number of Sheets",
        "default_material": "maplitho_75",
        "default_size": "a4",
        "default_binding": "loose",
        "default_color": "bw",
        "default_sides": "single",
    },
    "books": {
        "id": "books",
        "name": "Books / Study Manuals",
        "tag": "Bound books, theses & training guides",
        "image": "/assets/img/format-books.webp",
        "from_rate": "₹1.50 / sheet + binding",
        "highlights": ["Spiral, Wiro & Perfect Glue", "Hardcover Thesis Volumes", "Duplex crisp pagination"],
        "sheet_label": "Total Inner Sheets",
        "default_material": "bond_100",
        "default_size": "a4",
        "default_binding": "perfect_softcover",
        "default_color": "bw",
        "default_sides": "double",
    },
    "pamphlets": {
        "id": "pamphlets",
        "name": "Pamphlets / Flyers",
        "tag": "Marketing handouts & promotional drops",
        "image": "/assets/img/format-pamphlets.webp",
        "from_rate": "₹4.50 / sheet",
        "highlights": ["130 GSM Glossy Art Paper", "Full CMYK Vibrant Ink", "Tri-Fold & A5 Flyers"],
        "sheet_label": "Number of Pamphlet Sheets",
        "default_material": "glossy_130",
        "default_size": "a5",
        "default_binding": "loose",
        "default_color": "color",
        "default_sides": "double",
    },
    "brochures": {
        "id": "brochures",
        "name": "Brochures / Booklets",
        "tag": "Folded catalogs, lookbooks & menus",
        "image": "/assets/img/format-brochures.webp",
        "from_rate": "₹6.00 / sheet",
        "highlights": ["Saddle-Stitch Catalogs", "Double-Sided CMYK Gloss", "Annual Reports & Menus"],
        "sheet_label": "Total Booklet Sheets",
        "default_material": "glossy_130",
        "default_size": "a4",
        "default_binding": "saddle_stitch",
        "default_color": "color",
        "default_sides": "double",
    },
    "posters": {
        "id": "posters",
        "name": "Posters / Display Prints",
        "tag": "Large-format matte wall posters, signage & studio display prints",
        "image": "/assets/img/format-posters.webp",
        "from_rate": "₹18 / poster",
        "highlights": ["250 GSM Heavy Matte", "A3 & Large Display Sizes", "Rich CMYK Gallery Ink"],
        "sheet_label": "Number of Posters",
        "default_material": "matte_250",
        "default_size": "a3",
        "default_binding": "loose",
        "default_color": "color",
        "default_sides": "single",
    },
    "certificates": {
        "id": "certificates",
        "name": "Certificates / Official Awards",
        "tag": "Textured ivory achievement certificates, diplomas & citations",
        "image": "/assets/img/format-certificates.webp",
        "from_rate": "₹10 / certificate",
        "highlights": ["120 GSM Textured Ivory", "Sharp Seal & Foil Clarity", "A4 & Legal Formal Sizes"],
        "sheet_label": "Number of Certificates",
        "default_material": "ivory_120",
        "default_size": "a4",
        "default_binding": "loose",
        "default_color": "color",
        "default_sides": "single",
    },
    "cards": {
        "id": "cards",
        "name": "Cards / Invitations & Business",
        "tag": "Thick luxury invitation cards, business cards & custom greetings",
        "image": "/assets/img/format-cards.webp",
        "from_rate": "₹12 / card",
        "highlights": ["250 GSM Heavy Cardstock", "Single or Duplex CMYK", "Clean Precision Trim"],
        "sheet_label": "Number of Card Sheets",
        "default_material": "matte_250",
        "default_size": "a5",
        "default_binding": "loose",
        "default_color": "color",
        "default_sides": "double",
    },
}

CUSTOMER_AVATARS = [
    {"id": "avatar_1", "label": "Ochre Press", "url": "/assets/avatars/avatar_1.svg"},
    {"id": "avatar_2", "label": "Espresso Ink", "url": "/assets/avatars/avatar_2.svg"},
    {"id": "avatar_3", "label": "Forest Bindery", "url": "/assets/avatars/avatar_3.svg"},
    {"id": "avatar_4", "label": "Teal Registration", "url": "/assets/avatars/avatar_4.svg"},
    {"id": "avatar_5", "label": "Terracotta Proof", "url": "/assets/avatars/avatar_5.svg"},
    {"id": "avatar_6", "label": "Stone Folio", "url": "/assets/avatars/avatar_6.svg"},
]

ONLINE_ADVANCE_CHANNELS = [
    "UPI / QR Settlement",
    "Credit / Debit Card",
    "Net Banking",
]

SUPPORT_INFO = {
    "business_name": "Davalath Printers",
    "business_type": "Commercial Digital & Offset Print Studio",
    "email": "press@davalathprinters.example",
    "tracking_note": "Order stage updates appear live inside Order History (/account) during studio hours.",
    "hours": "Mon – Sat, 9:00 AM – 8:30 PM IST",
    "address": "Peenya Industrial Estate, Bengaluru, Karnataka, India",
    "gst_note": "12% GST itemized on receipts; simulated local settlement checkout in this studio build.",
}

STATES_CITIES: Dict[str, list[str]] = {
    "Andhra Pradesh": ["Visakhapatnam", "Vijayawada", "Guntur", "Tirupati", "Kakinada"],
    "Assam": ["Guwahati", "Silchar", "Dibrugarh", "Jorhat"],
    "Bihar": ["Patna", "Gaya", "Muzaffarpur", "Bhagalpur"],
    "Chandigarh": ["Chandigarh"],
    "Chhattisgarh": ["Raipur", "Bilaspur", "Bhilai"],
    "Delhi": ["New Delhi", "North Delhi", "South Delhi", "Dwarka", "Rohini"],
    "Goa": ["Panaji", "Margao", "Vasco da Gama", "Mapusa"],
    "Gujarat": ["Ahmedabad", "Surat", "Vadodara", "Rajkot", "Gandhinagar"],
    "Haryana": ["Gurugram", "Faridabad", "Panipat", "Ambala", "Karnal"],
    "Himachal Pradesh": ["Shimla", "Dharamshala", "Solan"],
    "Jharkhand": ["Ranchi", "Jamshedpur", "Dhanbad"],
    "Karnataka": ["Bengaluru", "Mysuru", "Mangaluru", "Hubballi-Dharwad", "Belagavi", "Kalaburagi", "Shivamogga", "Udupi"],
    "Kerala": ["Kochi", "Thiruvananthapuram", "Kozhikode", "Thrissur", "Kottayam"],
    "Madhya Pradesh": ["Indore", "Bhopal", "Jabalpur", "Gwalior", "Ujjain"],
    "Maharashtra": ["Mumbai", "Pune", "Nagpur", "Nashik", "Thane", "Chhatrapati Sambhajinagar"],
    "Odisha": ["Bhubaneswar", "Cuttack", "Rourkela", "Puri"],
    "Punjab": ["Ludhiana", "Amritsar", "Jalandhar", "Patiala", "Mohali"],
    "Rajasthan": ["Jaipur", "Jodhpur", "Udaipur", "Kota", "Ajmer"],
    "Tamil Nadu": ["Chennai", "Coimbatore", "Madurai", "Tiruchirappalli", "Salem", "Vellore"],
    "Telangana": ["Hyderabad", "Warangal", "Nizamabad", "Karimnagar"],
    "Uttar Pradesh": ["Lucknow", "Noida", "Ghaziabad", "Kanpur", "Varanasi", "Agra", "Prayagraj"],
    "Uttarakhand": ["Dehradun", "Haridwar", "Haldwani"],
    "West Bengal": ["Kolkata", "Howrah", "Siliguri", "Durgapur"],
}

DELIVERY_MODES: Dict[str, Dict[str, Any]] = {
    "standard": {
        "id": "standard",
        "name": "Standard Courier (Est. 2–3 business days)",
        "fee": 60.00,
        "free_over": 999.00,
        "tracking_info": "Courier dispatch details and press milestones are updated in your Order History.",
    },
    "express": {
        "id": "express",
        "name": "Priority Press Queue (Next business day Bengaluru dispatch est.)",
        "fee": 150.00,
        "free_over": None,
        "tracking_info": "Prioritized in print production; subject to press queue capacity and 16:00 IST cutoff.",
    },
    "pickup": {
        "id": "pickup",
        "name": "Counter Pickup — Peenya Industrial Estate, Bengaluru",
        "fee": 0.00,
        "free_over": 0.00,
        "tracking_info": "Ready-for-pickup status appears inside Order History once binding is finished.",
    },
}

PAYMENT_METHODS: Dict[str, Dict[str, Any]] = {
    "upi": {
        "id": "upi",
        "name": "UPI / QR Settlement",
        "subtitle": "100% online settlement confirmation via UPI apps",
        "instructions": "Records full 100% online order settlement in studio checkout (demo settlement mode — no live bank gateway debit) and unlocks PDF receipt download.",
        "badge": "100% Settlement",
        "advance_pct": 100,
    },
    "card": {
        "id": "card",
        "name": "Credit / Debit Card",
        "subtitle": "100% online settlement confirmation (Visa / Mastercard / RuPay)",
        "instructions": "Records full 100% order settlement locally without charging a live payment gateway and unlocks receipt download.",
        "badge": "100% Settlement",
        "advance_pct": 100,
    },
    "netbanking": {
        "id": "netbanking",
        "name": "Net Banking / NEFT",
        "subtitle": "Direct bank transfer settlement confirmation for bulk orders",
        "instructions": "Records full 100% settlement locally for corporate/bulk orders and unlocks your receipt PDF.",
        "badge": "100% Settlement · Bulk",
        "advance_pct": 100,
    },
    "cod": {
        "id": "cod",
        "name": "Cash on Delivery / UPI on Delivery",
        "subtitle": "50% advance recorded online · Remaining 50% due at delivery",
        "instructions": "Requires 50% advance settlement before entering press production. Remaining 50% balance is payable on delivery.",
        "badge": "50% Advance",
        "advance_pct": 50,
    },
}

ORDER_STATUSES = [
    "Pending Payment",
    "Confirmed",
    "In Printing",
    "Binding & Finishing",
    "Out for Delivery",
    "Completed",
    "Cancelled",
]

GST_RATE = 0.12
MIN_SHEETS = 1
MAX_SHEETS = 50000


def get_public_catalog() -> Dict[str, Any]:
    """Return all selectable print options and rate config for client UI rendering."""
    return {
        "product_types": list(PRODUCT_TYPES.values()),
        "materials": list(MATERIALS.values()),
        "sizes": list(SIZES.values()),
        "bindings": list(BINDINGS.values()),
        "color_modes": list(COLOR_MODES.values()),
        "print_sides": list(PRINT_SIDES.values()),
        "delivery_modes": list(DELIVERY_MODES.values()),
        "payment_methods": list(PAYMENT_METHODS.values()),
        "states_cities": STATES_CITIES,
        "avatars": CUSTOMER_AVATARS,
        "online_advance_channels": ONLINE_ADVANCE_CHANNELS,
        "support": SUPPORT_INFO,
        "gst_rate": GST_RATE,
        "min_sheets": MIN_SHEETS,
        "max_sheets": MAX_SHEETS,
        "currency": "INR",
        "currency_symbol": "₹",
    }


def calculate_estimate(
    sheets: int,
    material_id: str,
    size_id: str,
    binding_id: str,
    color_mode_id: str = "bw",
    print_side_id: str = "single",
    delivery_mode_id: str = "standard",
    product_type_id: str = "sheets",
) -> Dict[str, Any]:
    """Compute an authoritative itemized cost breakdown for a print order."""
    if product_type_id not in PRODUCT_TYPES:
        raise ValueError(f"Invalid print product type: {product_type_id}")
    if not isinstance(sheets, int) or sheets < MIN_SHEETS or sheets > MAX_SHEETS:
        raise ValueError(f"Number of sheets must be between {MIN_SHEETS} and {MAX_SHEETS}.")
    if material_id not in MATERIALS:
        raise ValueError(f"Invalid material: {material_id}")
    if size_id not in SIZES:
        raise ValueError(f"Invalid size: {size_id}")
    if binding_id not in BINDINGS:
        raise ValueError(f"Invalid binding type: {binding_id}")
    if color_mode_id not in COLOR_MODES:
        raise ValueError(f"Invalid color mode: {color_mode_id}")
    if print_side_id not in PRINT_SIDES:
        raise ValueError(f"Invalid print sides: {print_side_id}")
    if delivery_mode_id not in DELIVERY_MODES:
        raise ValueError(f"Invalid delivery mode: {delivery_mode_id}")

    ptype = PRODUCT_TYPES[product_type_id]
    mat = MATERIALS[material_id]
    sz = SIZES[size_id]
    bnd = BINDINGS[binding_id]
    col = COLOR_MODES[color_mode_id]
    side = PRINT_SIDES[print_side_id]
    dlv = DELIVERY_MODES[delivery_mode_id]

    per_sheet_rate = round(
        (col["base_rate"] * side["multiplier"] + mat["addon_per_sheet"]) * sz["multiplier"],
        2,
    )
    printing_cost = round(sheets * per_sheet_rate, 2)
    binding_cost = round(float(bnd["fee"]), 2)
    print_subtotal = round(printing_cost + binding_cost, 2)
    gst_amount = round(print_subtotal * GST_RATE, 2)

    if dlv["free_over"] is not None and print_subtotal >= dlv["free_over"]:
        delivery_fee = 0.00
    else:
        delivery_fee = round(float(dlv["fee"]), 2)

    total_cost = round(print_subtotal + gst_amount + delivery_fee, 2)

    return {
        "currency": "INR",
        "currency_symbol": "₹",
        "product_type_name": ptype["name"],
        "sheets": sheets,
        "material_name": mat["name"],
        "size_name": sz["name"],
        "binding_name": bnd["name"],
        "color_mode_name": col["name"],
        "print_side_name": side["name"],
        "delivery_mode_name": dlv["name"],
        "tracking_info": dlv["tracking_info"],
        "per_sheet_rate": per_sheet_rate,
        "printing_cost": printing_cost,
        "binding_cost": binding_cost,
        "print_subtotal": print_subtotal,
        "gst_rate_pct": int(round(GST_RATE * 100)),
        "gst_amount": gst_amount,
        "delivery_fee": delivery_fee,
        "total_cost": total_cost,
    }
