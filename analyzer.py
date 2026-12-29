"""BriefReady requirement analysis engine.

Converts raw, unstructured client messages into a structured 6-section project brief:
1. Original client request (preserved verbatim)
2. Confirmed requirements (strictly stated, concrete details only)
3. Unclear requirements (mentioned details requiring further clarification)
4. Missing information (essential brief details absent from the request)
5. Deliverables checklist (practical tasks derived from the request)
6. Questions for the client (specific questions tied to unclear & missing details)

Supports optional backend AI analysis (Gemini or OpenAI via environment variables)
with a deterministic, dynamic rule-based fallback so BriefReady works out of the box
without exposing any API keys to the frontend.
"""

from __future__ import annotations

import json
import os
import re
import urllib.error
import urllib.request
from typing import Any


# ---------------------------------------------------------------------------
# Reference lexicons for rule-based analysis
# ---------------------------------------------------------------------------

VAGUE_ADJECTIVES: dict[str, str] = {
    "modern": "Design aesthetic term — clarify preferred style, references, or brand guidelines.",
    "clean": "Subjective visual description — confirm layout density, typography, and reference sites.",
    "sleek": "Subjective visual description — confirm exact visual references and tone.",
    "nice": "Subjective quality term — clarify what specific look or user experience counts as 'nice'.",
    "cool": "Subjective style term — ask for 2–3 visual examples matching the intended vibe.",
    "attractive": "Subjective design goal — define visual standards or reference examples.",
    "professional": "Broad style expectation — clarify industry tone, colors, and brand assets.",
    "minimal": "Subjective layout style — confirm how much whitespace, content, and navigation is expected.",
    "minimalist": "Subjective layout style — confirm how much whitespace, content, and navigation is expected.",
    "simple": "Undefined complexity level — clarify exact scope, pages, or user steps required.",
    "basic": "Undefined feature depth — list the exact minimum features expected for launch.",
    "standard": "Unstated baseline — specify exactly which features or pages are considered 'standard'.",
    "user-friendly": "Broad usability goal — clarify target audience comfort level and key user journeys.",
    "user friendly": "Broad usability goal — clarify target audience comfort level and key user journeys.",
    "intuitive": "Broad UX expectation — define the primary user flows and acceptance criteria.",
    "seamless": "Undefined integration/UX quality — specify exact handoffs and expected behavior.",
    "engaging": "Subjective engagement goal — clarify interactive elements or target metrics.",
    "dynamic": "Ambiguous technical/visual term — clarify whether this means animations, live data, or CMS control.",
    "fast": "Unquantified performance requirement — define target load time or Core Web Vitals.",
    "secure": "Broad security requirement — specify authentication, compliance, or data protection needs.",
    "scalable": "Unquantified growth requirement — clarify expected user/traffic volume over 6–12 months.",
    "responsive": "Good baseline, but confirm target breakpoints and whether mobile-first design is expected.",
    "affordable": "Undefined budget range — confirm an explicit numerical budget ceiling.",
    "cheap": "Undefined budget range — confirm an explicit numerical budget ceiling.",
    "reasonable": "Subjective pricing or scope expectation — request a specific dollar/currency range.",
    "asap": "Urgent but imprecise timeline — confirm the exact target deadline or launch date.",
    "soon": "Imprecise timeframe — confirm a specific delivery date or milestone schedule.",
    "quickly": "Imprecise timeframe — confirm the exact deadline and priority scope.",
    "quickly as possible": "Imprecise timeframe — confirm the exact deadline and whether phased launch is possible.",
    "easy to manage": "Clarify whether non-technical staff need a CMS, admin panel, or training guide.",
    "easy to update": "Clarify what content types should be editable and who will manage updates.",
    "mobile friendly": "Confirm supported devices, browsers, and whether mobile app behavior is expected.",
    "mobile-friendly": "Confirm supported devices, browsers, and whether mobile app behavior is expected.",
    "seo friendly": "Clarify SEO scope (metadata, schema, sitemap, or ongoing keyword optimization).",
    "seo-friendly": "Clarify SEO scope (metadata, schema, sitemap, or ongoing keyword optimization).",
}

UNCERTAIN_PATTERNS: list[tuple[str, str]] = [
    (r"\b(maybe|might|possibly|probably|perhaps|potentially|tentative)\b", "Tentative wording — confirm whether this item is in scope for phase 1 or optional."),
    (r"\b(not sure|unsure|idk|don'?t know|haven'?t decided|undecided|tbd|to be decided)\b", "Explicitly undecided detail — needs a clear decision before development begins."),
    (r"\b(we'?ll see|figure out later|later on|down the road|eventually)\b", "Deferred requirement — clarify whether it belongs in the initial release or phase 2."),
    (r"\b(would be nice|nice to have|bonus|if possible|if time permits)\b", "Nice-to-have item — confirm priority and whether it affects budget or timeline."),
    (r"\b(similar to|kind of like|sort of like|something like|inspired by|version of|clone of)\b", "Comparison-based requirement — clarify which exact features and workflows to replicate or skip."),
    (r"\b(around|roughly|approximately|approx\.?|about)\s+(?:\$|€|£|₹|usd|inr|eur|gbp)?\d+(?:[\d,]*(?:\.\d+)?)?(?:\s*(?:k\b|pages?|screens?|products?|items?|users?|weeks?|months?|days?))?", "Approximate figure — confirm the exact agreed number or range."),
    (r"\b(a few|some|several|couple of|bunch of|various|many|multiple)\s+(pages|screens|features|users|products|sections|forms|items|integrations|languages|roles|emails|templates)\b", "Unquantified scope — specify the exact count and list of items needed."),
    (r"\b(etc\.?|and so on|and more|that kind of thing|stuff like that|other features)\b", "Open-ended requirement ('etc.') — list every required item explicitly to avoid scope creep."),
    (r"\b(thinking about|considering|exploring|hoping to|trying to)\b", "Exploratory wording — confirm if this requirement is approved for implementation."),
]

CONCRETE_FEATURE_PATTERNS: list[dict[str, Any]] = [
    {
        "key": "auth",
        "label": "User authentication & accounts",
        "regex": r"\b(login|log in|sign\s?up|sign\s?in|register|registration|user accounts?|authentication|password reset|oauth|sso|member portal)\b",
        "deliverable": ("Implement user authentication flow (sign up, login, logout, password reset)", "Development"),
    },
    {
        "key": "admin",
        "label": "Admin dashboard / panel",
        "regex": r"\b(admin\s?(?:panel|dashboard|portal|area|side)|back-?office|staff dashboard|management dashboard)\b",
        "deliverable": ("Build admin dashboard for managing site data and user actions", "Development"),
    },
    {
        "key": "dashboard",
        "label": "Dashboard / reporting interface",
        "regex": r"\b(dashboard|analytics view|reporting panel|metrics page|kpi tracker|charts?|graphs?)\b",
        "deliverable": ("Create data dashboard views with clear metrics and reporting components", "Development"),
    },
    {
        "key": "booking",
        "label": "Online booking / scheduling",
        "regex": r"\b(book(?:ing)?|appointment(?:s)?|schedul(?:e|ing)|reservation(?:s)?|calendar sync|time slots?|availability)\b",
        "deliverable": ("Build booking/scheduling flow with availability rules and confirmation notices", "Development"),
    },
    {
        "key": "ecommerce",
        "label": "E-commerce / shopping cart",
        "regex": r"\b(e-?commerce|online store|shop(?:ping)? cart|checkout|product catalog|product pages?|inventory|sku|variants?|wishlist|order tracking|add to cart)\b",
        "deliverable": ("Build product catalog, cart, and checkout workflow", "Development"),
    },
    {
        "key": "payments",
        "label": "Online payment processing",
        "regex": r"\b(payment(?:s)?|stripe|paypal|razorpay|square|checkout|subscription(?:s)?|billing|invoic(?:e|ing)|paid plans?|credit card)\b",
        "deliverable": ("Integrate payment processing and transaction confirmation handling", "Integrations"),
    },
    {
        "key": "contact_form",
        "label": "Contact / inquiry form",
        "regex": r"\b(contact form|inquiry form|enquiry form|lead form|quote form|request form|intake form|submission form|newsletter(?: sign-?up)?)\b",
        "deliverable": ("Build form with client/server validation, spam protection, and submission delivery", "Development"),
    },
    {
        "key": "cms",
        "label": "Content management / blog",
        "regex": r"\b(cms|blog|articles?|news section|wordpress|webflow|strapi|contentful|sanity|editable content|self-?manage)\b",
        "deliverable": ("Configure content management system and editable page/post templates", "Development"),
    },
    {
        "key": "search_filter",
        "label": "Search & filtering",
        "regex": r"\b(search bar|search feature|search functionality|filtering|filters?|sort(?:ing)?|pagination|categories|tags?)\b",
        "deliverable": ("Implement search, filtering, and sorting across primary records", "Development"),
    },
    {
        "key": "notifications",
        "label": "Notifications / emails",
        "regex": r"\b(email notifications?|sms|text alerts?|push notifications?|automated emails?|reminders?|welcome email|follow-?up emails?)\b",
        "deliverable": ("Set up automated notification triggers and message templates", "Integrations"),
    },
    {
        "key": "api_integration",
        "label": "Third-party API / CRM integration",
        "regex": r"\b(api|webhook(?:s)?|crm|hubspot|salesforce|mailchimp|zapier|google maps|maps integration|google analytics|slack|twilio|sendgrid|erp|sync with)\b",
        "deliverable": ("Configure and test required third-party API/service integrations", "Integrations"),
    },
    {
        "key": "file_upload",
        "label": "File uploads / media handling",
        "regex": r"\b(file upload(?:s)?|upload(?:s|ing)?|attachments?|pdf export|csv export|import csv|image gallery|photo gallery|portfolio gallery|videos?)\b",
        "deliverable": ("Implement media/file handling with validation, storage, and display views", "Development"),
    },
    {
        "key": "multilingual",
        "label": "Multi-language support",
        "regex": r"\b(multi-?lingual|multiple languages|translation(?:s)?|i18n|spanish|french|german|hindi|arabic|language switcher)\b",
        "deliverable": ("Add internationalization setup and language switching support", "Development"),
    },
    {
        "key": "seo",
        "label": "SEO setup",
        "regex": r"\b(seo|search engine optimization|meta tags?|sitemap|open graph|google ranking|analytics)\b",
        "deliverable": ("Configure on-page SEO basics (meta tags, semantic headings, sitemap, robots.txt)", "Launch"),
    },
    {
        "key": "redesign",
        "label": "Redesign / migration",
        "regex": r"\b(redesign|re-?design|revamp|overhaul|refresh|modernize|rebrand|rebuild|migrate|migration|existing site|current website|old site)\b",
        "deliverable": ("Audit existing website/app and map content migration and URL redirects", "Discovery"),
    },
    {
        "key": "map_location",
        "label": "Location / maps / directions",
        "regex": r"\b(map(?:s)?|directions|store locator|location finder|address|branches?)\b",
        "deliverable": ("Embed interactive map and location details for visitor directions", "Development"),
    },
    {
        "key": "reviews",
        "label": "Reviews / testimonials",
        "regex": r"\b(reviews?|testimonials?|ratings?|case studies?|social proof|client logos?)\b",
        "deliverable": ("Design and populate testimonials/reviews display section", "Design"),
    },
    {
        "key": "mobile_app",
        "label": "Mobile application",
        "regex": r"\b(ios|android|mobile app|app store|play store|react native|flutter|native app)\b",
        "deliverable": ("Design and develop mobile app screens and build release packages", "Development"),
    },
    {
        "key": "chat",
        "label": "Messaging / live chat",
        "regex": r"\b(live chat|chat widget|messaging|in-app chat|chatbot|support chat)\b",
        "deliverable": ("Integrate messaging or live chat widget with routing rules", "Integrations"),
    },
]

TECH_STACK_REGEX = re.compile(
    r"\b(react|next\.?js|vue|angular|svelte|html|css|javascript|typescript|tailwind|bootstrap|"
    r"python|flask|django|fastapi|node\.?js|express|php|laravel|wordpress|shopify|webflow|wix|"
    r"squarespace|framer|bubble|flutter|react native|swift|kotlin|postgres(?:ql)?|mysql|mongodb|"
    r"sqlite|supabase|firebase|aws|vercel|netlify|heroku|stripe|paypal|razorpay|square|hubspot|"
    r"salesforce|mailchimp|zendesk|notion|airtable|zapier|twilio|figma|rest api|graphql)\b",
    re.IGNORECASE,
)

PAGE_NAME_REGEX = re.compile(
    r"\b(home\s?page|about(?:\s+us)?\s?page?|services?\s?page?|pricing\s?page?|contact(?:\s+us)?\s?page?|"
    r"faq\s?page?|blog\s?page?|portfolio\s?page?|gallery\s?page?|menu\s?page?|checkout\s?page?|"
    r"cart\s?page?|landing\s?page|product\s?page|terms|privacy\s?policy|team\s?page|careers?\s?page?|"
    r"testimonials?\s?page?|login\s?page|dashboard\s?page|settings\s?page|profile\s?page)\b",
    re.IGNORECASE,
)

QUANTITY_REGEX = re.compile(
    r"\b(\d+\s*(?:\+\s*)?(?:pages?|screens?|products?|items?|sections?|users?|seats?|employees?|roles?|forms?|emails?|templates?|languages?|locations?|branches?|services?|courses?|listings?|steps?))\b",
    re.IGNORECASE,
)

BUDGET_REGEX = re.compile(
    r"(?:(?:\$|€|£|₹)\s*\d[\d,]*(?:\.\d{1,2})?(?:\s*[kKmM])?|"
    r"\b\d[\d,]*(?:\.\d{1,2})?\s*(?:usd|eur|gbp|inr|dollars?|euros?|pounds?|rupees?|k\b)|"
    r"\bbudget\b.{0,30}\d)",
    re.IGNORECASE,
)

TIMELINE_REGEX = re.compile(
    r"\b(by\s+(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?|monday|tuesday|wednesday|thursday|friday|next\s+(?:week|month|quarter|year)|end\s+of\s+(?:the\s+)?(?:week|month|quarter|year)|\d{1,2}/\d{1,2}(?:/\d{2,4})?|\d{4}-\d{2}-\d{2})|"
    r"in\s+\d+\s*(?:days?|weeks?|months?)|"
    r"within\s+\d+\s*(?:days?|weeks?|months?)|"
    r"\d+\s*(?:day|week|month)\s*(?:timeline|turnaround|deadline|sprint)|"
    r"q[1-4]\s*\d{4})\b",
    re.IGNORECASE,
)

AUDIENCE_REGEX = re.compile(
    r"\b(for\s+(?:our\s+|my\s+|local\s+|small\s+|enterprise\s+|b2b\s+|b2c\s+)?(?:customers|clients|patients|students|teachers|freelancers|teams|businesses|restaurants|shops|clinics|dentists|lawyers|realtors|agents|parents|members|visitors|subscribers|employees|staff|admins|users|startups|agencies|tourists|buyers|sellers|vendors|patients|guests|members|athletes|fitness enthusiasts|readers|listeners|creators|developers|designers|families|homeowners|drivers|travelers|pet owners)|"
    r"target audience|b2b|b2c|small business(?:es)?|enterprise clients|local customers|online shoppers)\b",
    re.IGNORECASE,
)

GOAL_REGEX = re.compile(
    r"\b(to\s+(?:increase|boost|grow|generate|capture|convert|streamline|automate|reduce|improve|replace|launch|sell|showcase|allow|enable|let|help|manage|track|collect|book|accept)\s+[^.;,\n]{5,65}|"
    r"goal is|main goal|objective is|purpose is|want to (?:increase|grow|sell|get more|automate|launch|replace|improve))\b",
    re.IGNORECASE,
)

CONTENT_ASSETS_REGEX = re.compile(
    r"\b(logo|brand guidelines|brand kit|copywriting|copy|text content|photos?|photography|images?|videos?|assets?|figma|mockups?|wireframes?|design files?|already have (?:a |the )?(?:logo|design|content|copy|photos|branding)|we(?:'ll| will) provide)\b",
    re.IGNORECASE,
)

HOSTING_DOMAIN_REGEX = re.compile(
    r"\b(domain|hosting|host|server|deploy(?:ment)?|aws|vercel|netlify|godaddy|namecheap|cloudflare|cpanel|ssl|dns|heroku|digitalocean|azure|gcp|app store|play store)\b",
    re.IGNORECASE,
)

LEGAL_COMPLIANCE_REGEX = re.compile(
    r"\b(gdpr|hipaa|pci|accessibility|wcag|ada|privacy policy|terms of service|cookie banner|tax|vat|gst|refund policy|shipping policy|compliance)\b",
    re.IGNORECASE,
)

MAINTENANCE_REGEX = re.compile(
    r"\b(maintenance|ongoing support|retainer|post-?launch|updates?|training|documentation|hand-?off|handover|bug fixes|sla|backup(?:s)?)\b",
    re.IGNORECASE,
)

APPROVAL_REGEX = re.compile(
    r"\b(stakeholders?|decision maker|approval|sign-?off|ceo|founder|manager|board|review cycle|feedback process|point of contact)\b",
    re.IGNORECASE,
)

PROJECT_SIGNAL_REGEX = re.compile(
    r"\b(website|web\s?site|web\s?app|webapp|app|application|portal|platform|store|e-?commerce|shop|"
    r"landing page|homepage|site|page|pages|dashboard|system|tool|software|bot|api|database|crm|"
    r"cms|blog|portfolio|redesign|rebuild|migrate|build|create|develop|design|launch|need|looking for|"
    r"want|feature|integration|booking|payment|checkout|login|admin|form|mobile|ios|android|shopify|"
    r"wordpress|webflow|react|python|flask|saas|mvp|prototype|backend|frontend|client|project|deadline|budget)\b",
    re.IGNORECASE,
)

COMMON_ENGLISH_VOWELS = re.compile(r"[aeiouyAEIOUY]")


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _normalize(text: str) -> str:
    """Normalize text for duplicate comparison."""
    return re.sub(r"[^a-z0-9]+", " ", text.lower()).strip()


def _clean_sentence(text: str) -> str:
    """Trim whitespace and stray bullet markers."""
    cleaned = re.sub(r"^\s*[-*•\d.)]+\s*", "", text).strip()
    cleaned = re.sub(r"\s+", " ", cleaned)
    return cleaned


def _split_clauses(raw_text: str) -> list[str]:
    """Break input into clean sentences/bullet clauses while keeping client wording."""
    lines = re.split(r"[\r\n]+", raw_text)
    clauses: list[str] = []
    for line in lines:
        line = _clean_sentence(line)
        if not line:
            continue
        # Split on sentence-ending punctuation without breaking decimals or URLs
        parts = re.split(r"(?<=[.!?])\s+(?=[A-Z0-9\"'“])|;\s+", line)
        for part in parts:
            part = _clean_sentence(part)
            if len(part) >= 4:
                clauses.append(part)
    return clauses


def _dedupe_items(items: list[dict[str, Any]], key: str) -> list[dict[str, Any]]:
    """Remove duplicate dicts by normalized string value of `key`."""
    seen: set[str] = set()
    unique: list[dict[str, Any]] = []
    for item in items:
        val = str(item.get(key, "")).strip()
        norm = _normalize(val)
        if not norm or norm in seen:
            continue
        seen.add(norm)
        unique.append(item)
    return unique


def _check_relevance(text: str) -> tuple[bool, str]:
    """Check whether input resembles a meaningful project request."""
    stripped = text.strip()
    words = re.findall(r"[A-Za-z0-9$€£₹]+", stripped)
    alpha_words = [w for w in words if re.search(r"[A-Za-z]", w)]

    if len(stripped) < 10 or len(words) < 3:
        return (
            False,
            "Your message is too short to analyze. Please paste a fuller client message describing the project, goals, or requested features.",
        )

    # Detect gibberish (e.g. "asdfghjkl qwert zxcvb")
    if alpha_words:
        vowel_words = [w for w in alpha_words if COMMON_ENGLISH_VOWELS.search(w)]
        repeated_char_words = [w for w in alpha_words if re.search(r"(.)\1{4,}", w.lower())]
        if len(vowel_words) / len(alpha_words) < 0.45 or len(repeated_char_words) >= max(1, len(alpha_words) // 2):
            return (
                False,
                "This input looks like random or placeholder characters rather than a project request. Please paste an actual client message or email.",
            )

    # Check if there are any project-related signals
    matches = PROJECT_SIGNAL_REGEX.findall(stripped)
    if not matches and len(words) < 18:
        return (
            False,
            "This doesn't appear to describe a software, web, or digital project request. Please paste a message describing what the client wants built, improved, or delivered.",
        )

    return True, ""


def _detect_project_type(text: str, feature_keys: set[str]) -> str:
    """Infer a concise project type strictly from keywords in the message."""
    low = text.lower()
    if "ecommerce" in feature_keys or re.search(r"\b(online store|e-?commerce|shopify|sell products|woocommerce)\b", low):
        return "E-Commerce Website"
    if "mobile_app" in feature_keys:
        return "Mobile Application"
    if "booking" in feature_keys:
        return "Booking & Scheduling Platform"
    if "redesign" in feature_keys and re.search(r"\b(site|website|homepage|wordpress|webflow)\b", low):
        return "Website Redesign"
    if re.search(r"\b(saas|mvp|web\s?app|portal|platform|software)\b", low) or ("auth" in feature_keys and "dashboard" in feature_keys):
        return "Web Application / SaaS MVP"
    if re.search(r"\blanding page\b", low):
        return "Landing Page"
    if re.search(r"\bportfolio\b", low):
        return "Portfolio Website"
    if re.search(r"\bblog\b", low):
        return "Content / Blog Website"
    if re.search(r"\bapi|backend|automation|script|integration\b", low) and "website" not in low:
        return "API / Automation Project"
    if "dashboard" in feature_keys or "admin" in feature_keys:
        return "Internal Tool / Dashboard"
    if re.search(r"\b(website|web\s?site|site|wordpress|webflow)\b", low):
        return "Business Website"
    return "Digital / Software Project"


def _build_summary(
    project_type: str,
    confirmed_count: int,
    unclear_count: int,
    missing_count: int,
) -> str:
    """Generate a simple, neutral summary line describing the analysis outcome."""
    if confirmed_count == 0 and unclear_count > 0:
        readiness = "Needs heavy clarification before scoping"
    elif missing_count >= 6 or unclear_count >= 4:
        readiness = "Early draft — follow up with the client before quoting"
    elif missing_count >= 3 or unclear_count >= 2:
        readiness = "Partially defined — a short discovery check will finalize scope"
    else:
        readiness = "Well-defined starting point — confirm remaining details to kick off"

    return (
        f"Detected a {project_type.lower()} request ({confirmed_count} confirmed, "
        f"{unclear_count} unclear, {missing_count} missing). Status: {readiness}."
    )


def _format_evidence(snippet: str, max_len: int = 130) -> str:
    snippet = snippet.strip().strip('"').strip("'")
    if len(snippet) > max_len:
        return snippet[: max_len - 1].rstrip() + "…"
    return snippet


def _truncate_phrase(text: str, max_len: int = 80) -> str:
    text = text.strip(" ,;:-")
    if len(text) > max_len:
        return text[: max_len - 1].rstrip() + "…"
    return text


def _build_unclear_question(item: dict[str, str]) -> str:
    """Craft a specific, polite question tied to an unclear requirement."""
    ev = _format_evidence(item.get("evidence", item.get("text", "")), 95)
    reason_low = item.get("reason", "").lower()

    if "subjective" in reason_low or "design" in reason_low or "visual" in reason_low or "style" in reason_low:
        return f'You mentioned "{ev}" — could you share 2–3 example sites or brand guidelines that reflect the exact look and feel you want?'
    if "comparison" in reason_low:
        return f'Regarding "{ev}" — which specific features or workflows from that reference are essential, and what should work differently for your project?'
    if "approximate" in reason_low:
        return f'You noted "{ev}" — can you confirm the exact number or range to include in scope?'
    if "timeline" in reason_low or "timeframe" in reason_low or "deadline" in reason_low:
        return f'You noted "{ev}" — do you have a firm target launch date, or an ideal week/month you are aiming for?'
    if "budget" in reason_low or "pricing" in reason_low:
        return f'You mentioned "{ev}" — could you share an approximate numerical budget range so we can recommend the right scope?'
    if "unquantified" in reason_low or "open-ended" in reason_low:
        return f'Regarding "{ev}" — could you list the exact items, pages, or features you need included in version 1?'
    if "performance" in reason_low:
        return f'You asked for "{ev}" — are there specific speed benchmarks, load-time targets, or hosting constraints we should plan for?'
    if "security" in reason_low:
        return f'You mentioned "{ev}" — are there specific security standards, login methods, or compliance requirements (e.g., GDPR, HIPAA, PCI) to meet?'
    if "scalable" in reason_low or "growth" in reason_low:
        return f'You mentioned "{ev}" — roughly how many users, orders, or concurrent visitors do you expect at launch and in 12 months?'
    if "tentative" in reason_low or "nice-to-have" in reason_low or "exploratory" in reason_low or "deferred" in reason_low:
        return f'You mentioned "{ev}" — should this be included in the initial launch scope, or saved for a later phase?'
    if "undecided" in reason_low:
        return f'Regarding "{ev}" — what options are you currently considering, and when do you expect to finalize that decision?'
    if "manage" in reason_low or "update" in reason_low:
        return f'You mentioned "{ev}" — who will be updating content after launch, and which sections should they be able to edit themselves?'
    if "seo" in reason_low:
        return f'Regarding "{ev}" — are you looking for basic on-page SEO setup only, or ongoing keyword research and content optimization as well?'
    if "question" in reason_low or ev.endswith("?"):
        return f'To answer your note "{ev}" clearly: what priority, budget, or constraint matters most when choosing the approach?'
    return f'Could you clarify what you have in mind for "{ev}" so we can estimate and plan it accurately?'


# ---------------------------------------------------------------------------
# Rule-based analyzer
# ---------------------------------------------------------------------------

def analyze_rule_based(raw_request: str) -> dict[str, Any]:
    """Perform dynamic, input-driven rule-based requirement analysis."""
    original_request = raw_request.strip()
    clauses = _split_clauses(original_request)
    low_full = original_request.lower()

    confirmed: list[dict[str, str]] = []
    unclear: list[dict[str, str]] = []
    feature_keys: set[str] = set()
    detected_features: list[dict[str, Any]] = []
    detected_pages: list[str] = []
    detected_tech: list[str] = []

    # 1. Extract concrete features referenced in the text
    for feat in CONCRETE_FEATURE_PATTERNS:
        m = re.search(feat["regex"], original_request, re.IGNORECASE)
        if m:
            feature_keys.add(feat["key"])
            detected_features.append(feat)
            matched_phrase = m.group(0).strip()
            confirmed.append({
                "text": f'{feat["label"]} (requested as "{matched_phrase}")',
                "evidence": matched_phrase,
            })

    # 2. Extract explicitly named pages
    for m in PAGE_NAME_REGEX.finditer(original_request):
        page_label = m.group(0).strip()
        if page_label.lower() not in {p.lower() for p in detected_pages}:
            detected_pages.append(page_label)
    if detected_pages:
        joined = ", ".join(p.title() for p in detected_pages[:10])
        confirmed.append({
            "text": f"Explicitly requested pages: {joined}",
            "evidence": joined,
        })

    # 3. Extract explicit quantities (skip approximate ones like "about 5 pages")
    for m in QUANTITY_REGEX.finditer(original_request):
        approx_before = re.search(
            r"\b(around|roughly|approximately|approx\.?|about)\s*$",
            original_request[: m.start()],
            re.IGNORECASE,
        )
        if approx_before:
            continue
        qty = m.group(0).strip()
        confirmed.append({
            "text": f"Stated scope quantity: {qty}",
            "evidence": qty,
        })

    # 4. Extract named technologies / platforms / tools
    for m in TECH_STACK_REGEX.finditer(original_request):
        tech = m.group(0).strip()
        if tech.lower() not in {t.lower() for t in detected_tech}:
            detected_tech.append(tech)
    if detected_tech:
        tech_list = ", ".join(detected_tech)
        confirmed.append({
            "text": f"Specified platform, tool, or technology: {tech_list}",
            "evidence": tech_list,
        })

    # 5. Extract explicit budget (only if concrete number is provided)
    budget_match = BUDGET_REGEX.search(original_request)
    has_concrete_budget = False
    if budget_match:
        b_text = budget_match.group(0).strip()
        approx_before = re.search(
            r"\b(around|roughly|approximately|approx\.?|about|maybe)\s*$",
            original_request[: budget_match.start()],
            re.IGNORECASE,
        )
        if approx_before:
            unclear.append({
                "text": f'Approximate budget: "{approx_before.group(0).strip()} {b_text}"',
                "reason": "Approximate pricing figure — confirm exact budget ceiling and currency.",
                "evidence": f"{approx_before.group(0).strip()} {b_text}",
            })
        else:
            has_concrete_budget = True
            confirmed.append({
                "text": f"Stated budget: {b_text}",
                "evidence": b_text,
            })

    # 6. Extract explicit timeline/deadline
    timeline_match = TIMELINE_REGEX.search(original_request)
    has_concrete_timeline = False
    if timeline_match:
        t_text = timeline_match.group(0).strip()
        has_concrete_timeline = True
        confirmed.append({
            "text": f"Stated timeline / deadline: {t_text}",
            "evidence": t_text,
        })

    # 7. Extract explicit audience
    audience_match = AUDIENCE_REGEX.search(original_request)
    has_audience = False
    if audience_match:
        a_text = audience_match.group(0).strip()
        has_audience = True
        confirmed.append({
            "text": f"Target audience mentioned: {a_text}",
            "evidence": a_text,
        })

    # 8. Extract explicit business goal
    goal_match = GOAL_REGEX.search(original_request)
    has_goal = False
    if goal_match:
        g_text = _truncate_phrase(goal_match.group(0).strip(), 95)
        has_goal = True
        confirmed.append({
            "text": f"Stated goal: {g_text}",
            "evidence": g_text,
        })

    # 9. Check mentioned content / branding assets
    has_assets = bool(CONTENT_ASSETS_REGEX.search(original_request))
    if has_assets:
        asset_match = CONTENT_ASSETS_REGEX.search(original_request)
        if asset_match:
            asset_clause = next(
                (c for c in clauses if asset_match.group(0).lower() in c.lower()),
                asset_match.group(0),
            )
            if re.search(r"\b(don'?t have|no logo|need a logo|need copy|help with content|missing)\b", asset_clause, re.IGNORECASE):
                unclear.append({
                    "text": f'Content/branding need mentioned: "{_format_evidence(asset_clause, 90)}"',
                    "reason": "Clarify whether brand assets and copywriting are part of this project scope or provided separately.",
                    "evidence": _format_evidence(asset_clause, 90),
                })
            elif re.search(r"\b(already have|we have|i have|will provide|we'?ll provide)\b", asset_clause, re.IGNORECASE):
                confirmed.append({
                    "text": f"Client-provided assets: {_format_evidence(asset_clause, 95)}",
                    "evidence": _format_evidence(asset_clause, 95),
                })

    # 10. Scan clauses for vague adjectives, tentative phrasing, and client questions
    flagged_vague_terms: set[str] = set()
    for clause in clauses:
        low_clause = clause.lower()

        # Client questions embedded in the message are inherently open/unclear
        if clause.endswith("?"):
            unclear.append({
                "text": f'Open question from client: "{_format_evidence(clause, 100)}"',
                "reason": "Open client question — needs an agreed answer before locking scope and estimate.",
                "evidence": _format_evidence(clause, 100),
            })
            continue

        # Uncertain / hedging / open-ended phrases
        matched_uncertain = False
        for pattern, reason in UNCERTAIN_PATTERNS:
            m = re.search(pattern, clause, re.IGNORECASE)
            if m:
                matched_uncertain = True
                phrase_ev = _format_evidence(clause, 100)
                unclear.append({
                    "text": f'"{m.group(0).strip()}" — {phrase_ev}',
                    "reason": reason,
                    "evidence": m.group(0).strip() if ("approximate" in reason.lower() or len(clause) > 100) else clause,
                })
                break

        # Subjective adjectives (avoid spamming duplicates across sentences)
        clause_vague_count = 0
        for term, reason in VAGUE_ADJECTIVES.items():
            if term in flagged_vague_terms:
                continue
            if re.search(rf"\b{re.escape(term)}\b", low_clause):
                flagged_vague_terms.add(term)
                clause_vague_count += 1
                snippet = _format_evidence(clause, 100)
                unclear.append({
                    "text": f'"{term}" requirement (from: "{snippet}")',
                    "reason": reason,
                    "evidence": term,
                })
                # Keep per-clause items scannable without hiding key vague terms
                if clause_vague_count >= 4:
                    break

    # 11. Catch custom stated clauses that didn't hit a known pattern (ensures unusual requests still yield real items)
    if not confirmed and clauses:
        for clause in clauses:
            is_vague = any(re.search(rf"\b{re.escape(t)}\b", clause.lower()) for t in VAGUE_ADJECTIVES)
            is_uncertain = any(re.search(p, clause, re.IGNORECASE) for p, _ in UNCERTAIN_PATTERNS)
            if not is_vague and not is_uncertain and not clause.endswith("?"):
                confirmed.append({
                    "text": f"Stated request detail: {_format_evidence(clause, 110)}",
                    "evidence": _format_evidence(clause, 110),
                })

    # If still zero confirmed requirements, add an honest note? No — rule 9 says NEVER invent confirmed requirements.
    # Leave confirmed_requirements empty if the client truly gave zero clear/concrete requirements.

    # Deduplicate confirmed and unclear items
    confirmed = _dedupe_items(confirmed, "text")
    unclear = _dedupe_items(unclear, "text")

    # 12. Infer project type
    project_type = _detect_project_type(original_request, feature_keys)

    # 13. Determine Missing Information (strictly what is absent from the request)
    missing: list[dict[str, str]] = []
    missing_questions: list[dict[str, str]] = []

    def add_missing(category: str, detail: str, question: str) -> None:
        missing.append({"category": category, "detail": detail})
        missing_questions.append({"question": question, "source": "missing", "context": category})

    if not has_goal:
        add_missing(
            "Project Goal & Success Metrics",
            "No clear business objective or definition of success is stated.",
            "What is the primary goal of this project, and how will you measure success after launch (e.g., leads, bookings, sales, time saved)?",
        )

    if not has_audience:
        add_missing(
            "Target Audience",
            "The message does not clearly describe who the primary users or customers are.",
            "Who is the target audience for this project, and what main action should they take when using it?",
        )

    if not detected_pages and not QUANTITY_REGEX.search(original_request) and len(detected_features) < 2:
        add_missing(
            "Detailed Scope & Feature List",
            "The exact list of pages, screens, or core features is not specified.",
            "Can you share a complete list of the pages, screens, or must-have features required for the first version?",
        )

    if not has_concrete_timeline:
        add_missing(
            "Timeline & Deadline",
            "No specific launch date, deadline, or milestone schedule is mentioned.",
            "What is your target launch date or timeline, and are there any hard deadlines (events, campaigns, or funding dates)?",
        )

    if not has_concrete_budget:
        add_missing(
            "Budget Range",
            "No confirmed budget range or spending limit is provided.",
            "Do you have a target budget range set aside for this project so we can tailor the scope accordingly?",
        )

    if not has_assets:
        add_missing(
            "Content & Brand Assets",
            "It is unclear who will provide text copy, images, logos, and brand guidelines.",
            "Do you already have a logo, brand guidelines, copywriting, and photos ready, or should those be included in our scope?",
        )

    if not detected_tech:
        add_missing(
            "Platform & Technical Preferences",
            "No preferred technology stack, CMS, or platform (e.g., Webflow, WordPress, custom code) is stated.",
            "Do you have a preferred platform or tech stack, or are you open to our recommendation based on maintainability and budget?",
        )

    if not HOSTING_DOMAIN_REGEX.search(original_request) and project_type != "API / Automation Project":
        add_missing(
            "Domain, Hosting & Deployment",
            "Domain ownership, hosting setup, and deployment account access are not mentioned.",
            "Do you already own a domain name and hosting account, or will you need help setting those up?",
        )

    # Context-specific missing items
    if "auth" in feature_keys and not re.search(r"\b(roles?|permissions?|admin|customer|staff|manager|owner|guest|tier)\b", low_full):
        add_missing(
            "User Roles & Permissions",
            "User accounts are requested, but user roles and access levels are not defined.",
            "What different user roles do you need (e.g., admin, staff, regular user), and what should each role be able to view or edit?",
        )

    if ("ecommerce" in feature_keys or "payments" in feature_keys) and not re.search(r"\b(stripe|paypal|razorpay|square|shopify payments)\b", low_full):
        add_missing(
            "Payment Gateway & Policies",
            "Online payments/store features are mentioned without specifying the payment provider, taxes, or refund flow.",
            "Which payment gateway do you want to use (e.g., Stripe, PayPal, Razorpay), and do you need tax, shipping, or refund rules configured?",
        )

    if "ecommerce" in feature_keys and not re.search(r"\b\d+\s*(?:products?|items?|skus?)\b", low_full):
        add_missing(
            "Product Catalog Size",
            "The number of products, categories, and product variants is not specified.",
            "Approximately how many products and categories will you launch with, and do items have variants (size, color, etc.)?",
        )

    if "booking" in feature_keys and not re.search(r"\b(google calendar|outlook|calendly|timezone|time zone|cancel|reschedule|buffer)\b", low_full):
        add_missing(
            "Booking Rules & Calendar Sync",
            "Booking functionality lacks cancellation rules, time-zone handling, or calendar integration details.",
            "Should bookings sync with Google/Outlook Calendar, and what rules apply for time zones, rescheduling, or cancellations?",
        )

    if "api_integration" in feature_keys and not re.search(r"\b(hubspot|salesforce|mailchimp|zapier|slack|twilio|sendgrid|stripe|google maps)\b", low_full):
        add_missing(
            "Integration Specifications",
            "Third-party integrations are referenced without naming exact services or data fields.",
            "Which exact third-party tools/APIs need to be connected, and what data should sync between them?",
        )

    if "redesign" in feature_keys and not re.search(r"https?://|\bwww\.|\.[a-z]{2,4}/", low_full):
        add_missing(
            "Existing Site URL & Analytics",
            "A redesign or migration is mentioned without providing the current site URL or SEO/traffic baseline.",
            "Could you share the URL of your current site and let us know what is working well or must be preserved (including SEO URLs)?",
        )

    if ("ecommerce" in feature_keys or "auth" in feature_keys or "contact_form" in feature_keys) and not LEGAL_COMPLIANCE_REGEX.search(original_request):
        add_missing(
            "Legal, Privacy & Accessibility",
            "No mention of privacy policy, terms, GDPR/cookie consent, or accessibility expectations.",
            "Do you have privacy/terms pages ready, and are there specific compliance or accessibility standards (e.g., GDPR, WCAG) to meet?",
        )

    if not APPROVAL_REGEX.search(original_request):
        add_missing(
            "Decision Maker & Feedback Process",
            "It is not clear who reviews deliverables and gives final sign-off.",
            "Who will be the main point of contact for feedback, and who has final approval on designs and launch?",
        )

    if not MAINTENANCE_REGEX.search(original_request):
        add_missing(
            "Post-Launch Maintenance & Handover",
            "Ongoing support, updates, bug-fix window, and team training are not covered.",
            "Will you need ongoing maintenance, hosting support, or team training after launch, or just a clean handover?",
        )

    # 14. Build practical Deliverables Checklist derived from the message
    deliverables: list[dict[str, Any]] = []

    def add_deliverable(title: str, category: str) -> None:
        deliverables.append({"title": title, "category": category, "checked": False})

    add_deliverable(
        f"Finalize confirmed scope document & timeline for the {project_type.lower()}",
        "Discovery",
    )

    if detected_pages:
        page_summary = ", ".join(p.title() for p in detected_pages[:6])
        add_deliverable(f"Create structure/wireframes for confirmed pages ({page_summary})", "Design")
    else:
        add_deliverable("Draft sitemap/screen flow and key page wireframes", "Design")

    add_deliverable(
        "Prepare visual design direction and responsive mockups for approval",
        "Design",
    )

    for feat in detected_features:
        title, category = feat["deliverable"]
        add_deliverable(title, category)

    if detected_tech:
        add_deliverable(
            f"Set up project environment using stated stack ({', '.join(detected_tech[:4])})",
            "Development",
        )
    elif not detected_features:
        add_deliverable("Implement core requested functionality based on clarified requirements", "Development")

    if project_type == "Mobile Application":
        add_deliverable("Test app flows across target iOS/Android screen sizes and devices", "QA & Testing")
        add_deliverable("Prepare app store submission assets and production build", "Launch")
    elif project_type == "API / Automation Project":
        add_deliverable("Test edge cases, error handling, and data accuracy with sample payloads", "QA & Testing")
        add_deliverable("Deploy service and deliver API/usage documentation", "Launch")
    else:
        add_deliverable("Test responsiveness, browser compatibility, forms, and core user flows", "QA & Testing")
        add_deliverable("Deploy to production environment and verify live configuration", "Launch")

    add_deliverable("Deliver final handover notes and walkthrough with client", "Handover")

    deliverables = _dedupe_items(deliverables, "title")

    # 15. Build Questions for the Client (from unclear + missing, avoiding redundant questions)
    questions: list[dict[str, str]] = []
    grouped_design_terms: list[str] = []
    asked_topics: set[str] = set()

    for item in unclear:
        reason_low = item.get("reason", "").lower()
        ev = _format_evidence(item.get("evidence", "Unclear detail"), 60)

        if any(k in reason_low for k in ("subjective", "design", "visual", "style")):
            grouped_design_terms.append(ev)
            continue

        if any(k in reason_low for k in ("timeline", "timeframe", "deadline")):
            asked_topics.add("timeline")
        if any(k in reason_low for k in ("budget", "pricing")):
            asked_topics.add("budget")

        questions.append({
            "question": _build_unclear_question(item),
            "source": "unclear",
            "context": ev,
        })

    if grouped_design_terms:
        terms_str = ", ".join(f'"{t}"' for t in grouped_design_terms[:4])
        questions.insert(
            0,
            {
                "question": f"You described the style as {terms_str} — could you share 2–3 reference sites or brand guidelines that reflect the exact look and feel you want?",
                "source": "unclear",
                "context": ", ".join(grouped_design_terms[:4]),
            },
        )

    for mq in missing_questions:
        ctx_low = mq.get("context", "").lower()
        if "timeline" in ctx_low and "timeline" in asked_topics:
            continue
        if "budget" in ctx_low and "budget" in asked_topics:
            continue
        questions.append(mq)

    questions = _dedupe_items(questions, "question")

    # Assign stable sequential IDs
    for idx, c in enumerate(confirmed, start=1):
        c["id"] = f"c{idx}"
    for idx, u in enumerate(unclear, start=1):
        u["id"] = f"u{idx}"
    for idx, m in enumerate(missing, start=1):
        m["id"] = f"m{idx}"
    for idx, d in enumerate(deliverables, start=1):
        d["id"] = f"d{idx}"
    for idx, q in enumerate(questions, start=1):
        q["id"] = f"q{idx}"

    word_count = len(original_request.split())
    summary = _build_summary(project_type, len(confirmed), len(unclear), len(missing))

    return {
        "success": True,
        "is_relevant": True,
        "analysis_mode": "rule-based",
        "project_type": project_type,
        "summary": summary,
        "original_request": original_request,
        "confirmed_requirements": confirmed,
        "unclear_requirements": unclear,
        "missing_information": missing,
        "deliverables": deliverables,
        "client_questions": questions,
        "meta": {
            "word_count": word_count,
            "confirmed_count": len(confirmed),
            "unclear_count": len(unclear),
            "missing_count": len(missing),
            "deliverables_count": len(deliverables),
            "questions_count": len(questions),
        },
    }


# ---------------------------------------------------------------------------
# Optional AI-assisted analyzer (server-side API key only)
# ---------------------------------------------------------------------------

AI_SYSTEM_PROMPT = """You are BriefReady, a careful project requirement analyst helping freelancers and small development teams turn unclear client messages into clear, structured project briefs.

STRICT RULES:
1. Preserve the original client request verbatim in "original_request".
2. NEVER invent confirmed requirements. "confirmed_requirements" may contain ONLY concrete details explicitly stated by the client.
3. Put subjective, vague, tentative, unquantified, or comparison-based phrases (e.g., "modern", "maybe", "like Airbnb", "a few pages", "ASAP") in "unclear_requirements" with a concise reason.
4. Put essential absent details (e.g., budget, timeline, target audience, content ownership, integrations, compliance) in "missing_information". Do not list items already clearly stated.
5. Avoid duplicate items across all sections.
6. Generate a practical "deliverables" checklist derived directly from the client's request.
7. Generate specific, polite "client_questions" directly tied to the unclear and missing items, quoting the client's words where helpful.
8. Use simple, professional language.
9. If the input is not a real project request (irrelevant text or gibberish), set "is_relevant": false and provide a polite "message".

Return ONLY valid JSON matching this exact structure:
{
  "is_relevant": true,
  "project_type": "Short project category",
  "summary": "1-2 sentence neutral summary",
  "original_request": "Exact input string",
  "confirmed_requirements": [{"text": "...", "evidence": "short quote from input"}],
  "unclear_requirements": [{"text": "...", "reason": "...", "evidence": "short quote from input"}],
  "missing_information": [{"category": "...", "detail": "..."}],
  "deliverables": [{"title": "...", "category": "Discovery|Design|Development|Integrations|QA & Testing|Launch|Handover"}],
  "client_questions": [{"question": "...", "source": "unclear|missing", "context": "short label"}]
}"""


def _validate_and_normalize_ai_payload(data: dict[str, Any], original_request: str, mode: str) -> dict[str, Any]:
    """Ensure AI output conforms strictly to the frontend contract."""
    if not data.get("is_relevant", True):
        return {
            "success": True,
            "is_relevant": False,
            "analysis_mode": mode,
            "original_request": original_request,
            "message": str(data.get("message") or "This message does not appear to be a project request. Please paste a client message describing what needs to be built."),
        }

    confirmed = []
    for i, item in enumerate(data.get("confirmed_requirements") or [], start=1):
        if isinstance(item, dict) and item.get("text"):
            confirmed.append({
                "id": f"c{i}",
                "text": str(item["text"]).strip(),
                "evidence": str(item.get("evidence") or "").strip(),
            })

    unclear = []
    for i, item in enumerate(data.get("unclear_requirements") or [], start=1):
        if isinstance(item, dict) and item.get("text"):
            unclear.append({
                "id": f"u{i}",
                "text": str(item["text"]).strip(),
                "reason": str(item.get("reason") or "Needs further clarification.").strip(),
                "evidence": str(item.get("evidence") or "").strip(),
            })

    missing = []
    for i, item in enumerate(data.get("missing_information") or [], start=1):
        if isinstance(item, dict) and (item.get("detail") or item.get("category")):
            missing.append({
                "id": f"m{i}",
                "category": str(item.get("category") or "General").strip(),
                "detail": str(item.get("detail") or "").strip(),
            })

    deliverables = []
    for i, item in enumerate(data.get("deliverables") or [], start=1):
        if isinstance(item, dict) and item.get("title"):
            deliverables.append({
                "id": f"d{i}",
                "title": str(item["title"]).strip(),
                "category": str(item.get("category") or "Development").strip(),
                "checked": False,
            })

    questions = []
    for i, item in enumerate(data.get("client_questions") or [], start=1):
        if isinstance(item, dict) and item.get("question"):
            source = str(item.get("source") or "missing").strip().lower()
            if source not in ("unclear", "missing"):
                source = "missing"
            questions.append({
                "id": f"q{i}",
                "question": str(item["question"]).strip(),
                "source": source,
                "context": str(item.get("context") or "").strip(),
            })

    return {
        "success": True,
        "is_relevant": True,
        "analysis_mode": mode,
        "project_type": str(data.get("project_type") or "Project Request").strip(),
        "summary": str(data.get("summary") or _build_summary(
            str(data.get("project_type") or "project"),
            len(confirmed),
            len(unclear),
            len(missing),
        )).strip(),
        "original_request": original_request,
        "confirmed_requirements": confirmed,
        "unclear_requirements": unclear,
        "missing_information": missing,
        "deliverables": deliverables,
        "client_questions": questions,
        "meta": {
            "word_count": len(original_request.split()),
            "confirmed_count": len(confirmed),
            "unclear_count": len(unclear),
            "missing_count": len(missing),
            "deliverables_count": len(deliverables),
            "questions_count": len(questions),
        },
    }


def _call_gemini(raw_request: str, api_key: str) -> dict[str, Any]:
    model = os.environ.get("GEMINI_MODEL", "gemini-2.5-flash").strip() or "gemini-2.5-flash"
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={api_key}"
    payload = {
        "system_instruction": {"parts": [{"text": AI_SYSTEM_PROMPT}]},
        "contents": [{"role": "user", "parts": [{"text": f"Client message:\n{raw_request}"}]}],
        "generationConfig": {
            "temperature": 0.2,
            "responseMimeType": "application/json",
        },
    }
    req = urllib.request.Request(
        url,
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=20) as resp:
        body = json.loads(resp.read().decode("utf-8"))
    text = body["candidates"][0]["content"]["parts"][0]["text"]
    parsed = json.loads(text)
    return _validate_and_normalize_ai_payload(parsed, raw_request.strip(), mode="ai-gemini")


def _call_openai(raw_request: str, api_key: str) -> dict[str, Any]:
    model = os.environ.get("OPENAI_MODEL", "gpt-4o-mini").strip() or "gpt-4o-mini"
    url = "https://api.openai.com/v1/chat/completions"
    payload = {
        "model": model,
        "temperature": 0.2,
        "response_format": {"type": "json_object"},
        "messages": [
            {"role": "system", "content": AI_SYSTEM_PROMPT},
            {"role": "user", "content": f"Client message:\n{raw_request}"},
        ],
    }
    req = urllib.request.Request(
        url,
        data=json.dumps(payload).encode("utf-8"),
        headers={
            "Content-Type": "application/json",
            "Authorization": f"Bearer {api_key}",
        },
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=20) as resp:
        body = json.loads(resp.read().decode("utf-8"))
    text = body["choices"][0]["message"]["content"]
    parsed = json.loads(text)
    return _validate_and_normalize_ai_payload(parsed, raw_request.strip(), mode="ai-openai")


# ---------------------------------------------------------------------------
# Public entrypoint
# ---------------------------------------------------------------------------

def analyze_project_request(raw_request: str) -> dict[str, Any]:
    """Validate, analyze, and return a structured BriefReady response."""
    if not isinstance(raw_request, str) or not raw_request.strip():
        raise ValueError("Please enter a client project request before generating a brief.")

    cleaned = raw_request.strip()
    if len(cleaned) > 15000:
        raise ValueError("Your message is too long (maximum 15,000 characters). Please shorten it and try again.")

    is_relevant, message = _check_relevance(cleaned)
    if not is_relevant:
        return {
            "success": True,
            "is_relevant": False,
            "analysis_mode": "validation",
            "original_request": cleaned,
            "message": message,
        }

    # Try configured backend AI provider first; gracefully fall back to rule-based logic
    gemini_key = os.environ.get("GEMINI_API_KEY", "").strip()
    openai_key = os.environ.get("OPENAI_API_KEY", "").strip()

    if gemini_key:
        try:
            return _call_gemini(cleaned, gemini_key)
        except (urllib.error.URLError, KeyError, ValueError, TimeoutError, OSError):
            pass

    if openai_key:
        try:
            return _call_openai(cleaned, openai_key)
        except (urllib.error.URLError, KeyError, ValueError, TimeoutError, OSError):
            pass

    return analyze_rule_based(cleaned)
