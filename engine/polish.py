from __future__ import annotations

import re
from typing import Iterable, Literal, Optional, Tuple

PolishMode = Literal["casual", "formal", "code_prompt"]

FILLER_PATTERNS = [
    r"\b(?:um+|uh+|uhm+|er+|erm+|ah+|hmm+)\b[,\.]?\s*",
    r"\byou know\b[,\.]?\s*",
    r"\bi mean\b[,\.]?\s*",
    r"\bsort of\b\s*",
    r"\bkind of\b\s*",
    r"\bbasically\b[,\.]?\s*",
    r"\bactually\b[,\.]?\s*",
    r"\bliterally\b[,\.]?\s*",
    r"\bfor sure\b[,\.]?\s*(?=[a-z])",
    r"(?:(?<=^)|(?<=[\s,]))like,\s+",
    r"\s+\blike\b(?=\s+(?:a|an|the|this|that|my|your|our|to|we|i|it|they|very|really|super|just)\b)",
]

FORMAL_REPLACEMENTS = [
    (r"\bgonna\b", "going to"),
    (r"\bwanna\b", "want to"),
    (r"\bgotta\b", "have to"),
    (r"\bkinda\b", "somewhat"),
    (r"\bsorta\b", "somewhat"),
    (r"\blemme\b", "let me"),
    (r"\bgimme\b", "give me"),
    (r"\bcause\b", "because"),
    (r"\bcuz\b", "because"),
    (r"\bdont\b", "don't"),
    (r"\bcant\b", "can't"),
    (r"\bwont\b", "won't"),
    (r"\bdidnt\b", "didn't"),
    (r"\bisnt\b", "isn't"),
    (r"\barent\b", "aren't"),
    (r"\bim\b", "I'm"),
    (r"\bive\b", "I've"),
    (r"\bill\b", "I'll"),
    (r"\byeah\b", "yes"),
    (r"\byep\b", "yes"),
    (r"\bnope\b", "no"),
    (r"\bhey\b", "hello"),
    (r"\bthanks\b", "thank you"),
    (r"\bthx\b", "thank you"),
    (r"\bpls\b", "please"),
    (r"\bplz\b", "please"),
]

CODE_PROMPT_REPLACEMENTS = [
    (r"\bfast api\b", "FastAPI"),
    (r"\btype script\b", "TypeScript"),
    (r"\bjava script\b", "JavaScript"),
    (r"\btail wind\b", "Tailwind CSS"),
    (r"\bnext js\b", "Next.js"),
    (r"\bvoice flow\b", "voice-flow"),
    (r"\bdot tsx\b", ".tsx"),
    (r"\bdot ts\b", ".ts"),
    (r"\bdot jsx\b", ".jsx"),
    (r"\bdot js\b", ".js"),
    (r"\bdot py\b", ".py"),
    (r"\bdot json\b", ".json"),
    (r"\bdot md\b", ".md"),
    (r"\bdot css\b", ".css"),
    (r"\bdot env\b", ".env"),
    (r"\bnew line\b", "\n"),
    (r"\bnext line\b", "\n"),
    (r"\bopen paren\b", "("),
    (r"\bclose paren\b", ")"),
    (r"\bapi\b", "API"),
    (r"\bui\b", "UI"),
    (r"\bux\b", "UX"),
    (r"\bsql\b", "SQL"),
    (r"\bsqlite\b", "SQLite"),
    (r"\bjson\b", "JSON"),
    (r"\bhttp\b", "HTTP"),
    (r"\bhttps\b", "HTTPS"),
    (r"\bcors\b", "CORS"),
    (r"\bwpm\b", "WPM"),
    (r"\bfft\b", "FFT"),
    (r"\bcss\b", "CSS"),
    (r"\bhtml\b", "HTML"),
    (r"\bcli\b", "CLI"),
    (r"\bllm\b", "LLM"),
    (r"\bmacos\b", "macOS"),
    (r"\bgithub\b", "GitHub"),
    (r"\bvite\b", "Vite"),
    (r"\breact\b", "React"),
    (r"\belectron\b", "Electron"),
    (r"\bfastapi\b", "FastAPI"),
    (r"\bpydantic\b", "Pydantic"),
    (r"\btypescript\b", "TypeScript"),
    (r"\bjavascript\b", "JavaScript"),
    (r"\btailwind\b", "Tailwind"),
]


def _capitalize_sentences(text: str) -> str:
    if not text:
        return ""
    lines = text.split("\n")
    out_lines = []
    for line in lines:
        s = line.strip()
        if not s:
            out_lines.append("")
            continue
        # Capitalize standalone pronoun "i"
        s = re.sub(r"\bi\b(?=['\s,\.!\?;:]|$)", "I", s)
        # Capitalize start of line and after sentence punctuation
        s = s[0].upper() + s[1:]
        s = re.sub(
            r"([\.!\?]\s+)([a-z])",
            lambda m: m.group(1) + m.group(2).upper(),
            s,
        )
        out_lines.append(s)
    return "\n".join(out_lines)


def _apply_custom_dictionary(
    text: str, custom_terms: Optional[Iterable[dict | str]]
) -> str:
    if not custom_terms:
        return text
    result = text
    # Sort longer phrases first so multi-word replacements win
    pairs: list[tuple[str, str]] = []
    for term in custom_terms:
        if isinstance(term, str):
            clean = term.strip()
            if clean:
                pairs.append((clean, clean))
        elif isinstance(term, dict):
            word = str(term.get("word", "")).strip()
            replacement = str(term.get("replacement", "")).strip() or word
            if word:
                pairs.append((word, replacement))
    pairs.sort(key=lambda p: len(p[0]), reverse=True)
    for word, replacement in pairs:
        pattern = re.compile(r"\b" + re.escape(word) + r"\b", flags=re.IGNORECASE)
        result = pattern.sub(lambda _m, r=replacement: r, result)
    return result


def polish_text(
    raw_text: str,
    mode: PolishMode = "casual",
    custom_terms: Optional[Iterable[dict | str]] = None,
) -> Tuple[str, int]:
    """Clean filler words, fix casing/punctuation, and respect custom dictionary."""
    if not raw_text or not raw_text.strip():
        return "", 0

    text = raw_text.strip()
    removed_count = 0

    # Preserve non-Latin scripts (Devanagari for Marathi/Hindi, Arabic, CJK, etc.) without English mangling
    has_non_latin = any(ord(ch) > 0x024F for ch in text)
    if has_non_latin:
        text = re.sub(r"[ \t]+", " ", text).strip()
        return text, 0

    # 1. Remove filler words and disfluencies
    for pat in FILLER_PATTERNS:
        text, n = re.subn(pat, "", text, flags=re.IGNORECASE)
        removed_count += n

    # 2. Collapse immediate duplicate words ("the the" -> "the")
    text, dup_n = re.subn(
        r"\b([a-zA-Z]+)(?:\s+\1\b)+", r"\1", text, flags=re.IGNORECASE
    )
    removed_count += dup_n

    # 3. Clean stray spacing around punctuation
    text = re.sub(r"[ \t]+", " ", text)
    text = re.sub(r"\s+([,\.\!\?;:])", r"\1", text)
    text = re.sub(r",(?:\s*,)+", ",", text)
    text = re.sub(r"^\s*[,;:\s]+", "", text)
    text = re.sub(r"([,\.\!\?;:])([^\s\n\.])", r"\1 \2", text)
    text = re.sub(r"\s*\n\s*", "\n", text)

    # 4. Mode-specific normalization
    if mode == "formal":
        for pat, repl in FORMAL_REPLACEMENTS:
            text = re.sub(pat, repl, text, flags=re.IGNORECASE)
        # Ensure formal mode ends with proper punctuation
        if text and text[-1] not in ".!?":
            text += "."
    elif mode == "code_prompt":
        for pat, repl in CODE_PROMPT_REPLACEMENTS:
            text = re.sub(pat, repl, text, flags=re.IGNORECASE)
        # Attach spoken file extensions directly to the preceding token ("main .py" -> "main.py")
        text = re.sub(
            r"\s+(\.(?:tsx|ts|jsx|js|py|json|md|css|env))\b", r"\1", text
        )
        # Keep trailing spaces neat around newlines
        text = re.sub(r"[ \t]+\n", "\n", text)
        text = re.sub(r"\n[ \t]+", "\n", text)
    else:
        # Casual: soften leading/trailing punctuation nicely
        if text and text[-1] not in ".!?" and len(text.split()) >= 5:
            text += "."

    # 5. Apply custom dictionary terms so preferred casing & jargon always win
    text = _apply_custom_dictionary(text, custom_terms)

    # 6. Final sentence capitalization pass (preserve custom-cased first word if already mixed case)
    if text:
        lines = text.split("\n")
        out_lines = []
        for line in lines:
            s = line.strip()
            if not s:
                out_lines.append("")
                continue
            s = re.sub(r"\bi\b(?=['\s,\.!\?;:]|$)", "I", s)
            # Only uppercase first letter if the first token is all-lowercase
            first_token = s.split()[0]
            if first_token.islower() and not first_token.startswith("."):
                s = s[0].upper() + s[1:]
            s = re.sub(
                r"([\.!\?]\s+)([a-z])",
                lambda m: m.group(1) + m.group(2).upper(),
                s,
            )
            out_lines.append(s)
        text = "\n".join(out_lines)

    return text.strip(), removed_count
