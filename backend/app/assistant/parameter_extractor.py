import re

NUMBER_WORDS = {
    "zero": 0, "one": 1, "two": 2, "three": 3, "four": 4, "five": 5,
    "six": 6, "seven": 7, "eight": 8, "nine": 9, "ten": 10,
    "eleven": 11, "twelve": 12, "thirteen": 13, "fourteen": 14, "fifteen": 15,
    "sixteen": 16, "seventeen": 17, "eighteen": 18, "nineteen": 19, "twenty": 20,
    "thirty": 30, "forty": 40, "fifty": 50, "sixty": 60, "seventy": 70,
    "eighty": 80, "ninety": 90, "hundred": 100,
}

# Product specs that must NOT be confused with order quantities
SPEC_PATTERN = re.compile(r"\b\d+(?:\.\d+)?\s*(?:w|kw|v|mah|gb|tb|mb|l|ml|kg|g|mg|cm|mm|inch|in|oz)\b", re.IGNORECASE)


def extract_quantity_and_clean_text(text: str) -> tuple[int | None, str]:
    """Extract an order/stock quantity while ignoring product specs like 20W, 128GB, 1L."""
    # Temporarily mask specs so we don't parse "20" from "20W"
    masked = SPEC_PATTERN.sub(" __SPEC__ ", text)

    # Check "N dozen"
    m_dozen = re.search(r"\b(\d+)\s+dozen\b", masked, re.IGNORECASE)
    if m_dozen:
        qty = int(m_dozen.group(1)) * 12
        cleaned = (text[:m_dozen.start()] + text[m_dozen.end():]).strip()
        return qty, cleaned

    # Check numeric quantity
    m_num = re.search(r"\b(\d+)\b(?:\s*(?:units?|pcs?|pieces?|packets?|boxes?|items?))?", masked, re.IGNORECASE)
    if m_num:
        qty = int(m_num.group(1))
        return qty, text

    # Check number words
    for word, val in NUMBER_WORDS.items():
        if re.search(rf"\b{word}\b", masked, re.IGNORECASE):
            return val, text

    return None, text
