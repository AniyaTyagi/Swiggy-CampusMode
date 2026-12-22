"""Text helpers shared by training (train.py) and serving (recommend.py).

`analyze` is pickled *by reference* inside recommender_artifacts.joblib, so keep this
module importable as `text_utils` and keep `analyze` deterministic.
"""
import re

STOPWORDS = frozenset("""
i im am a an the and or but is are be to of in on at by for with without my me we us our you it this that some any one
want wants need needs crave craving like love get give show find suggest recommend please pls something anything stuff
thing things food meal eat eating hungry hunger bhookh very really so too much more little bit have has got budget under
below within upto up max maximum around about only just total rupee rupees rupaye rs inr now today tonight tomorrow break
good best nice tasty delicious can could would should will what which where how mujhe mera meri mere chahiye chahie khana
khane ka ki ke me mein se hai hu hun person people persons pax also plus etc not no non less evening morning afternoon
late night time quickly fast soon hurry asap min mins minute minutes hr hrs hour hours per each
""".split())

SYNONYMS = {
    "teekha": "spicy", "teekhi": "spicy", "chatpata": "spicy", "masaledar": "spicy",
    "mitha": "sweet", "meetha": "sweet", "dessert": "sweet", "desserts": "sweet", "mithai": "sweet",
    "tea": "chai", "milkshake": "shake", "drink": "beverage", "drinks": "beverage", "juice": "beverage",
    "nashta": "snacks", "naashta": "snacks", "chawal": "rice", "maggie": "maggi",
}

_TOKEN = re.compile(r"[a-z]+")


def stem(word: str) -> str:
    """Tiny suffix stemmer so snack/snacks, roll/rolls, fries/fry match."""
    if len(word) <= 3:
        return word
    if re.search(r"(ches|shes|xes|sses)$", word):
        return word[:-2]
    if word.endswith("ies") and len(word) > 4:
        return word[:-3] + "y"
    if word.endswith("s") and not word.endswith(("ss", "us")):
        return word[:-1]
    return word


def analyze(text: str) -> list[str]:
    tokens = []
    for raw in _TOKEN.findall(str(text).lower()):
        if raw in STOPWORDS:
            continue
        mapped = SYNONYMS.get(raw, raw)
        token = stem(mapped)
        if len(token) >= 2 and token not in STOPWORDS:
            tokens.append(token)
    return tokens


_NON_VEG = re.compile(r"\b(?:non[\s-]?veg(?:etarian)?|not\s+veg(?:etarian)?|no\s+veg(?:etarian)?|nonveg)\b")
_VEG = re.compile(r"\b(?:veg|vegetarian|vegan|pure veg|shakahari)\b")
_AVOID_SPICY = re.compile(
    r"\b(?:not|no|non|less|without|kam)\s+(?:too\s+|very\s+)?(?:spicy|spice|teekha|teekhi|chilli|mirchi)\b|\bmild\b"
)
_SPICY = re.compile(r"\b(?:spicy|teekha|teekhi|chatpata|masaledar)\b")
_CHEAP = re.compile(r"\b(?:cheap|cheapest|sasta|sasti|affordable|low cost|economical|pocket friendly|budget friendly)\b")
_HOURS = re.compile(r"(\d+(?:\.\d+)?)\s*(?:hours?|hrs?)\b")
_MINUTES = re.compile(r"(\d+(?:\.\d+)?)\s*(?:minutes?|mins?)\b")
_MONEY = [
    re.compile(r"(?:₹|\brs\.?|\binr\b)\s*\d+(?:\.\d+)?"),
    re.compile(r"\d+(?:\.\d+)?\s*(?:₹|/-|rs\b\.?|rupees?\b|rupaye\b|inr\b)"),
    re.compile(r"\b(?:under|below|upto|up to|within|max|budget(?: of| is)?|less than)\s*(?:₹|rs\.?)?\s*\d+(?:\.\d+)?\b"),
]


def parse_query(query: str) -> dict:
    """Pull diet / spice / time / price-intent out of free text so they act as filters, not as search words."""
    text = " " + str(query).lower().replace("’", "'") + " "
    text = re.sub(r"(\d),(?=\d{2,3}\b)", r"\1", text)

    max_time = None
    for pattern, factor in ((_HOURS, 60), (_MINUTES, 1)):
        for match in pattern.finditer(text):
            value = float(match.group(1)) * factor
            if value > 0:
                max_time = value if max_time is None else min(max_time, value)
        text = pattern.sub(" ", text)
    text_budget = None
    for pattern in _MONEY:
        match = pattern.search(text)
        if match and text_budget is None:
            number = re.search(r"\d+(?:\.\d+)?", match.group(0))
            value = float(number.group(0)) if number else 0
            text_budget = value if value >= 1 else None
        text = pattern.sub(" ", text)

    non_veg = bool(_NON_VEG.search(text))
    text = _NON_VEG.sub(" ", text)
    veg = (not non_veg) and bool(_VEG.search(text))
    text = _VEG.sub(" ", text)
    avoid_spicy = bool(_AVOID_SPICY.search(text))
    text = _AVOID_SPICY.sub(" ", text)
    spicy = (not avoid_spicy) and bool(_SPICY.search(text))
    cheap = bool(_CHEAP.search(text))
    text = _CHEAP.sub(" ", text)

    return {
        "clean_query": re.sub(r"\s+", " ", text).strip(),
        "veg_only": veg,
        "non_veg_only": non_veg,
        "spicy_only": spicy,
        "avoid_spicy": avoid_spicy,
        "cheap": cheap,
        "max_time": int(max_time) if max_time is not None else None,
        "budget": text_budget,
    }
