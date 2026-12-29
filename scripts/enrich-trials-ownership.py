#!/usr/bin/env python3
"""Enrich database/trials.sqlite with CT.gov v2 structural arms, collaborators, canonical assets, and ownership verification (Round 4.1 P0)."""
from __future__ import annotations

import argparse
import concurrent.futures
import json
import math
import re
import sqlite3
import subprocess
import time
import urllib.parse
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
TRI_DB = ROOT / "database" / "trials.sqlite"
PUB_DB = ROOT / "database" / "public.sqlite"
RIGHTS_PATH = ROOT / "data" / "verified_asset_rights.json"

VALID_DRUG_TYPES = {"DRUG", "BIOLOGICAL", "COMBINATION_PRODUCT", "GENETIC"}
VERIFIED_OWNERSHIP_STATUSES = {
    "co_developed_verified",
    "co_commercialized_verified",
    "licensed_verified",
    "verified_wholly_owned",
}
NON_ZERO_VALUE_DISCLOSURE = (
    "Excluded from default verified valuation pending verified economic rights; "
    "exclusion does not imply zero asset value."
)


def is_valid_specific_source_url(url: object) -> bool:
    if not isinstance(url, str):
        return False
    u = url.strip()
    if not u.startswith(("https://", "http://")):
        return False
    low = u.lower()
    if "sec.gov/edgar/browse/" in low and "cik=" in low:
        return False
    if "sec.gov/cgi-bin/browse-edgar" in low:
        return False
    return True


def _is_valid_share(val: object, *, strictly_positive: bool) -> bool:
    if isinstance(val, bool) or not isinstance(val, (int, float)):
        return False
    f = float(val)
    if not math.isfinite(f):
        return False
    return (0.0 < f <= 1.0) if strictly_positive else (0.0 <= f <= 1.0)


def is_valid_verified_registry_entry(entry: dict) -> bool:
    if entry.get("evidenceStatus") != "verified":
        return False
    if entry.get("rightsEvidenceTier") != "verified_economic_rights":
        return False
    if entry.get("ownershipStatus") not in VERIFIED_OWNERSHIP_STATUSES:
        return False
    if not _is_valid_share(entry.get("economicShare"), strictly_positive=True):
        return False
    if not _is_valid_share(entry.get("costShare"), strictly_positive=False):
        return False
    if not is_valid_specific_source_url(entry.get("sourceUrl")):
        return False
    for req_field in ("accessionNumber", "disclosureDate", "relevantSection", "territory"):
        v = entry.get(req_field)
        if not isinstance(v, str) or not v.strip():
            return False
    return True

CT_FIELDS = (
    "NCTId,BriefTitle,OfficialTitle,OrgStudyIdInfo,SecondaryIdInfo,"
    "LeadSponsorName,LeadSponsorClass,CollaboratorName,CollaboratorClass,"
    "ArmGroupLabel,ArmGroupType,ArmGroupDescription,ArmGroupInterventionName,"
    "InterventionType,InterventionName,InterventionOtherName,InterventionArmGroupLabel"
)

# Sponsor subsidiaries/affiliates excluded when checking for EXTERNAL industry collaborators
AFFILIATE_ALIASES: dict[str, set[str]] = {
    "jnj": {"janssen", "actelion", "johnson", "momenta", "taris", "abiomed", "proteologix", "shockwave", "intra-cellular"},
    "pfe": {"pfizer", "seagen", "wyeth", "hospira", "biohaven", "arena", "global blood", "trillium", "array"},
    "bmy": {"bristol-myers", "bristol myers", "celgene", "karuna", "mirati", "turning point", "myokardia", "rayzebio"},
    "sny": {"sanofi", "genzyme", "aventis", "principia", "translate bio", "kadmon", "provention"},
    "amgn": {"amgen", "horizon", "chemocentryx", "five prime", "teneobio", "onyx"},
    "azn": {"astrazeneca", "alexion", "medimmune", "fusion", "gracell", "cincor", "ikos"},
    "nvs": {"novartis", "sandoz", "alcon", "morphosys", "chinook", "mariana", "avexis", "medicines company"},
    "mrk": {"merck sharp", "merck & co", "organon", "accelerons", "prometheus", "imago", "harpoon", "eyebiotech"},
    "tak": {"takeda", "shire", "millennium", "ariad", "nimbus"},
    "gsk": {"glaxosmithkline", "gsk", "viiv", "tesaro", "sierra", "bellus", "affinia"},
    "abbv": {"abbvie", "allergan", "pharmacyclics", "immunogen", "cerevel", "landos", "celsius"},
    "gild": {"gilead", "kite", "immunomedics", "cymabay", "forty seven", "myr"},
    "lly": {"eli lilly", "loxo", "dice", "point biopharma", "morphic", "versanis", "prevail", "dermira"},
    "teva": {"teva", "auspex", "cephalon", "nupat"},
    "regn": {"regeneron", "decibel"},
    "vrtx": {"vertex", "alpine"},
    "nvo": {"novo nordisk", "dicerna", "forma", "embark", "inversago"},
    "biib": {"biogen", "reata", "hi-bio"},
}

# Verified unambiguous investigational code prefixes -> issuer ticker(s)
SPONSOR_CODE_PREFIXES: dict[str, tuple[str, ...]] = {
    "jnj": ("JNJ-", "CNTO ", "CNTO-", "TAR-", "ARN-", "M281"),
    "teva": ("TEV-", "TEV", "TV-"),
    "abbv": ("ABBV-", "ABT-", "ABBV"),
    "pfe": ("PF-", "PF0", "RN-", "BHV-", "BGB-"),
    "lly": ("LY3", "LY2", "LY1", "LY-"),
    "mrk": ("MK-", "V940"),
    "bmy": ("BMS-", "CC-"),
    "azn": ("AZD", "MEDI", "ALXN"),
    "gsk": ("GSK", "SB-"),
    "regn": ("REGN",),
    "vrtx": ("VX-",),
    "amgn": ("AMG ", "AMG-", "AMG", "ABP ", "ABP-", "HZNP-"),
    "biib": ("BIIB",),
    "mrna": ("MRNA-", "MRNA"),
    "bntx": ("BNT",),
    "alny": ("ALN-",),
    "ions": ("IONIS-", "ION-", "ISIS "),
    "srpt": ("SRP-",),
    "rmc": (),
    "rvmd": ("RMC-",),
    "nuvb": ("NUV-", "AB-"),
    "arwr": ("ARO-",),
    "incy": ("INCB", "INCY"),
    "tak": ("TAK-", "TAK"),
    "sny": ("SAR",),
    "nvo": ("NNC", "NN9", "NN"),
    "gild": ("GS-", "KITE-"),
    "exel": ("XL", "XB"),
    "nbix": ("NBI-",),
    "axsm": ("AXS-",),
    "bbio": ("BBP-",),
    "rare": ("UX",),
    "bcrx": ("BCX",),
    "bmrn": ("BMN ", "BMN-"),
    "vrdn": ("VRDN-",),
    "sndx": ("SNDX-",),
    "nvs": ("NVP-", "LOU", "FFX", "IAG", "CFZ", "VAY"),
}

# Secondary placeholder / class descriptor check applied ONLY AFTER structural arm resolution
NON_INVESTIGATIONAL_CLASSES = (
    "placebo",
    "saline",
    "normal saline",
    "sodium chloride",
    "standard of care",
    "standard therapy",
    "active reference comparator",
    "reference comparator",
    "active comparator",
    "physician's choice",
    "investigator's choice",
    "best supportive care",
    "chemotherapy",
    "antibiotics",
    "androgen deprivation therapy",
    "ssri",
    "snri",
    "selective serotonin reuptake inhibitor",
    "serotonin-norepinephrine reuptake inhibitor",
    "steroid",
    "corticosteroid",
    "background therapy",
    "rescue therapy",
    "rescue medication",
    "bridging therapy",
    "conditioning regimen",
    "lymphodepletion",
    "no intervention",
    "observation",
    "sham",
)

SOC_ARM_LABEL_RE = re.compile(
    r"\b(standard\s+of\s+care|standard\s+therapy|comparator|control\s+arm|reference\s+comparator|investigator['’]?s?\s+choice|physician['’]?s?\s+choice|best\s+supportive\s+care)\b",
    re.I,
)
CODE_EXTRACT_RE = re.compile(r"\b([A-Z]{2,6})[- ]?(\d{3,10}[A-Z]?)\b")


def strip_dose_and_route(name: str) -> str:
    s = (name or "").lower().replace("®", " ").replace("™", " ")
    s = re.sub(r"\([^)]*(subsequent|cohort|optional|bridging|rescue|arm\s*[a-z0-9]|part\s*[a-z0-9]|only|matching|comparator|control|placebo)[^)]*\)", " ", s)
    s = re.sub(r"\b(dose\s*regimen\s*[a-z0-9]+|dose\s*level\s*[a-z0-9]+|dose\s*[a-z0-9]+|low\s*dose|high\s*dose|regimen\s*[a-z0-9]+|cohort\s*[a-z0-9]+|monotherapy|combination|subcutaneous|intravenous|oral|topical|intramuscular|intrathecal|intravesical|injection|infusion|tablet|capsule|powder|solution|suspension|extended[- ]release|film[- ]coated|autoinjector|prefilled|pen|sodium|hydrochloride|succinate|fumarate|mesylate|tartrate|acetate|sc|iv|po|im|odt|xr|er|ir|sr)\b", " ", s)
    s = re.sub(r"\b\d+(\.\d+)?\s*(mg/kg|mg/m2|mcg/kg|mg|mcg|ug|g|ml|iu|units?|%)\b", " ", s)
    # Never strip digits from hyphenated or short-prefix investigational codes (e.g. mRNA-4157, ABBV-123, CNTO 1959)
    s = re.sub(r"(?<![a-z0-9-])\d+(\.\d+)?(?=\s|$)", " ", s) if re.search(r"[a-z]{6,}", s) else s
    s = re.sub(r"[^a-z0-9-]+", " ", s)
    s = re.sub(r"\s+", " ", s).strip(" -")
    return s


def norm_token(name: str) -> str:
    return re.sub(r"[^a-z0-9]+", "", (name or "").lower())


def is_placeholder_class(name: str) -> bool:
    low = (name or "").lower().strip()
    if not low:
        return True
    for p in NON_INVESTIGATIONAL_CLASSES:
        if low == p or low.startswith(p + " ") or f"({p})" in low:
            return True
    if "ssri" in low and "snri" in low:
        return True
    if "active reference comparator" in low or "standard of care" in low:
        return True
    return False


def effective_arm_type(arm: dict, num_experimental: int) -> str:
    atype = (arm.get("type") or "").upper()
    label = arm.get("label") or ""
    if atype == "EXPERIMENTAL" and num_experimental >= 2 and SOC_ARM_LABEL_RE.search(label):
        return "ACTIVE_COMPARATOR"
    return atype


def classify_arm_role(iv: dict, arms: list[dict]) -> tuple[str, list[str]]:
    """Determine structural arm role purely from CT.gov v2 armGroups metadata."""
    if not arms:
        return "unclassified_no_arms", []

    iv_name = (iv.get("name") or "").strip()
    iv_type = (iv.get("type") or "").strip()
    iv_full = f"{iv_type.title()}: {iv_name}" if iv_type else iv_name
    iv_name_low = iv_name.lower()
    iv_labels = {str(lbl).strip().lower() for lbl in (iv.get("armGroupLabels") or []) if lbl}

    num_exp = sum(1 for a in arms if (a.get("type") or "").upper() == "EXPERIMENTAL")
    matched_types: set[str] = set()
    matched_labels: list[str] = []

    for a in arms:
        albl = str(a.get("label") or "").strip()
        albl_low = albl.lower()
        a_ivs = [str(x).strip().lower() for x in (a.get("interventionNames") or [])]
        linked = (
            albl_low in iv_labels
            or any(x == iv_full.lower() or x.endswith(": " + iv_name_low) for x in a_ivs)
        )
        if linked:
            eff = effective_arm_type(a, num_exp)
            if eff:
                matched_types.add(eff)
            matched_labels.append(albl)

    if not matched_types:
        return "unclassified_no_arms", matched_labels

    has_exp = "EXPERIMENTAL" in matched_types
    has_placebo = bool(matched_types & {"PLACEBO_COMPARATOR", "SHAM_COMPARATOR"})
    has_active_comp = bool(matched_types & {"ACTIVE_COMPARATOR", "NO_INTERVENTION"})
    has_other = "OTHER" in matched_types

    if has_exp and has_active_comp:
        return "background_therapy", matched_labels
    if has_exp and has_placebo:
        # In placebo-controlled trials with crossover/open-label extension, the investigational
        # drug may also appear in the PLACEBO_COMPARATOR arm; keep it eligible for strict
        # ownership verification (Placebo/SoC/third-party drugs are still excluded below).
        return "experimental", matched_labels
    if has_exp:
        return "experimental", matched_labels
    if has_placebo and not has_active_comp:
        return "placebo_comparator", matched_labels
    if has_active_comp:
        return "active_comparator", matched_labels
    if has_other:
        return "other_arm", matched_labels
    return "unclassified_no_arms", matched_labels


def is_external_collaborator(ticker: str, sponsor_name: str, company_name: str, collab: dict) -> bool:
    if (collab.get("class") or "").upper() != "INDUSTRY":
        return False
    cname = (collab.get("name") or "").lower()
    if not cname:
        return False
    t = ticker.lower()
    if any(alias in cname for alias in AFFILIATE_ALIASES.get(t, set())):
        return False
    # Check normalized prefix overlap with lead sponsor or company name
    s_tokens = [w for w in re.findall(r"[a-z]{4,}", (sponsor_name + " " + company_name).lower()) if w not in {"inc", "corp", "company", "limited", "pharmaceuticals", "therapeutics", "biosciences", "biotech", "sciences", "research", "development", "holdings", "group", "international"}]
    if any(tok in cname for tok in s_tokens[:2]):
        return False
    return True


def matches_sponsor_code(ticker: str, strings: list[str]) -> str | None:
    t = ticker.lower()
    prefixes = SPONSOR_CODE_PREFIXES.get(t, ())
    for s in strings:
        if not s:
            continue
        up = s.upper().strip()
        for pref in prefixes:
            if up.startswith(pref.upper()) and any(ch.isdigit() for ch in up):
                return pref
            if re.search(rf"(?<![A-Z0-9]){re.escape(pref.upper())}\d{{2,10}}", up):
                return pref
        # Generic ticker-prefixed drug code e.g. RVMD-123 / SNDX-5613 (len >= 3)
        if len(t) >= 3 and re.search(rf"(?<![A-Z0-9]){re.escape(t.upper())}-\d{{2,10}}(?![A-Z0-9])", up):
            return t.upper() + "-"
    return None


def load_reference_data(pub_db: Path = PUB_DB):
    rights_raw = json.loads(RIGHTS_PATH.read_text()) if RIGHTS_PATH.exists() else {}
    rights_by_ticker: dict[str, list[dict]] = {}
    for entry in rights_raw.get("rights", []):
        t = entry["ticker"].lower()
        rights_by_ticker.setdefault(t, []).append(entry)
    ext_owners: dict[str, str] = {
        strip_dose_and_route(k): v
        for k, v in (rights_raw.get("external_third_party_owners") or {}).items()
    }
    ext_owners_tok: dict[str, str] = {
        norm_token(k): v
        for k, v in (rights_raw.get("external_third_party_owners") or {}).items()
    }

    # Build FDA innovator drug ownership map from public.sqlite (NDA/BLA only, excluding ANDA & 351(k) biosimilars!)
    fda_by_ticker: dict[str, set[str]] = {}
    fda_global_owners: dict[str, set[str]] = {}
    company_names: dict[str, str] = {}
    with sqlite3.connect(pub_db) as pub:
        for t, name in pub.execute("SELECT ticker, name FROM companies"):
            company_names[str(t).lower()] = str(name)
        for t, name, ing, appl_type, pathway in pub.execute(
            "SELECT ticker, name, ingredient, appl_type, regulatory_pathway FROM products"
        ):
            tid = str(t).lower()
            at = str(appl_type or "").upper()
            pw = str(pathway or "")
            if at == "ANDA" or "351(k)" in pw:
                continue
            if at not in ("NDA", "BLA", ""):
                continue
            for raw_n in (name, ing):
                if not raw_n:
                    continue
                for part in re.split(r"[;/,]", str(raw_n)):
                    stem = strip_dose_and_route(part)
                    if len(stem) >= 4:
                        fda_by_ticker.setdefault(tid, set()).add(stem)
                        fda_global_owners.setdefault(stem, set()).add(tid)
                        nt = norm_token(stem)
                        if len(nt) >= 5:
                            fda_by_ticker.setdefault(tid, set()).add(nt)
                            fda_global_owners.setdefault(nt, set()).add(tid)
    return rights_by_ticker, ext_owners, ext_owners_tok, fda_by_ticker, fda_global_owners, company_names


def evaluate_trial_ownership(
    ticker: str,
    sponsor_name: str,
    org_study_id: str | None,
    collaborators: list[dict],
    arms: list[dict],
    ivs_detail: list[dict],
    ref_data: tuple,
) -> dict:
    rights_by_ticker, ext_owners, ext_owners_tok, fda_by_ticker, fda_global_owners, company_names = ref_data
    t = ticker.lower()
    comp_name = company_names.get(t, "")
    ext_collabs = [
        c["name"]
        for c in collaborators
        if is_external_collaborator(t, sponsor_name, comp_name, c)
    ]

    t_rights = rights_by_ticker.get(t, [])
    rights_lookup: dict[str, dict] = {}
    for entry in t_rights:
        keys = [entry["canonicalAsset"], *(entry.get("aliases") or [])]
        for k in keys:
            rights_lookup[strip_dose_and_route(k)] = entry
            rights_lookup[norm_token(k)] = entry

    own_fda = fda_by_ticker.get(t, set())

    evaluated: list[dict] = []
    for iv in ivs_detail:
        itype = (iv.get("type") or "").upper()
        if itype not in VALID_DRUG_TYPES:
            continue
        raw_name = (iv.get("name") or "").strip()
        other_names = [str(x).strip() for x in (iv.get("otherNames") or []) if x]
        arm_role, arm_labels = classify_arm_role(iv, arms)
        stem = strip_dose_and_route(raw_name) or raw_name.lower()
        ntok = norm_token(stem)
        all_forms = [raw_name, *other_names]
        all_stems = [strip_dose_and_route(x) for x in all_forms if strip_dose_and_route(x)]
        all_ntoks = [norm_token(x) for x in all_forms if norm_token(x)]

        # Exclude non-experimental arm roles immediately
        if arm_role in ("placebo_comparator", "active_comparator", "background_therapy"):
            evaluated.append({
                "name": raw_name,
                "otherNames": other_names,
                "armRole": arm_role,
                "armLabels": arm_labels,
                "canonicalAsset": stem,
                "ownershipStatus": f"excluded_{arm_role}",
                "rightsEvidenceTier": "excluded_non_sponsor",
                "evidenceStatus": "not_applicable",
                "economicShare": 0.0,
                "costShare": 0.0,
                "territory": None,
                "eligibleForValuation": False,
                "basis": f"Structural CT.gov v2 arm role: {arm_role}",
                "partner": None,
                "sourceUrl": None,
                "accessionNumber": None,
                "disclosureDate": None,
                "relevantSection": None,
            })
            continue

        # Secondary placeholder / class descriptor check
        if is_placeholder_class(raw_name):
            evaluated.append({
                "name": raw_name,
                "otherNames": other_names,
                "armRole": arm_role,
                "armLabels": arm_labels,
                "canonicalAsset": stem,
                "ownershipStatus": "excluded_placeholder_class",
                "rightsEvidenceTier": "excluded_non_sponsor",
                "evidenceStatus": "not_applicable",
                "economicShare": 0.0,
                "costShare": 0.0,
                "territory": None,
                "eligibleForValuation": False,
                "basis": "Non-investigational placeholder or generic therapy class descriptor.",
                "partner": None,
                "sourceUrl": None,
                "accessionNumber": None,
                "disclosureDate": None,
                "relevantSection": None,
            })
            continue

        # 1. Verified Rights Registry (authoritative, handles verified economic rights AND explicitly downgraded/encumbered assets)
        reg_hit = None
        for k in (*all_stems, *all_ntoks):
            if k in rights_lookup:
                reg_hit = rights_lookup[k]
                break
        if reg_hit is not None:
            src_url = reg_hit.get("sourceUrl")
            clean_src = src_url if is_valid_specific_source_url(src_url) else None
            if is_valid_verified_registry_entry(reg_hit):
                evaluated.append({
                    "name": raw_name,
                    "otherNames": other_names,
                    "armRole": arm_role,
                    "armLabels": arm_labels,
                    "canonicalAsset": reg_hit["canonicalAsset"],
                    "ownershipStatus": reg_hit["ownershipStatus"],
                    "rightsEvidenceTier": "verified_economic_rights",
                    "evidenceStatus": "verified",
                    "economicShare": float(reg_hit["economicShare"]),
                    "costShare": float(reg_hit["costShare"]),
                    "territory": reg_hit.get("territory"),
                    "eligibleForValuation": True,
                    "basis": reg_hit["rationale"],
                    "partner": reg_hit.get("partner"),
                    "sourceUrl": clean_src,
                    "accessionNumber": reg_hit.get("accessionNumber"),
                    "disclosureDate": reg_hit.get("disclosureDate"),
                    "relevantSection": reg_hit.get("relevantSection"),
                })
            else:
                evaluated.append({
                    "name": raw_name,
                    "otherNames": other_names,
                    "armRole": arm_role,
                    "armLabels": arm_labels,
                    "canonicalAsset": reg_hit["canonicalAsset"],
                    "ownershipStatus": reg_hit.get("ownershipStatus") or "unverified_economic_rights",
                    "rightsEvidenceTier": "verified_asset_association",
                    "evidenceStatus": "unverified",
                    "economicShare": None,
                    "costShare": None,
                    "territory": reg_hit.get("territory"),
                    "eligibleForValuation": False,
                    "basis": reg_hit.get("rationale") or "Registry entry lacks verified filing-level economic/cost rights terms.",
                    "partner": reg_hit.get("partner"),
                    "sourceUrl": clean_src,
                    "accessionNumber": reg_hit.get("accessionNumber"),
                    "disclosureDate": reg_hit.get("disclosureDate"),
                    "relevantSection": reg_hit.get("relevantSection"),
                })
            continue

        # 2. Cross-company third-party innovator ownership (FDA NDA/BLA owned solely by another issuer OR external owner table)
        is_own_fda = any((k in own_fda) for k in (*all_stems, *all_ntoks) if len(k) >= 4)
        ext_owner_name = None
        for k in all_stems:
            if k in ext_owners:
                ext_owner_name = ext_owners[k]
                break
        if ext_owner_name is None:
            for k in all_ntoks:
                if k in ext_owners_tok:
                    ext_owner_name = ext_owners_tok[k]
                    break
        other_fda_owners: set[str] = set()
        if not is_own_fda:
            for k in (*all_stems, *all_ntoks):
                if len(k) >= 5 and k in fda_global_owners:
                    other_fda_owners |= (fda_global_owners[k] - {t})
        if not is_own_fda and (ext_owner_name is not None or len(other_fda_owners) > 0):
            owner_lbl = ext_owner_name or ", ".join(sorted(x.upper() for x in other_fda_owners)[:3])
            evaluated.append({
                "name": raw_name,
                "otherNames": other_names,
                "armRole": arm_role,
                "armLabels": arm_labels,
                "canonicalAsset": stem,
                "ownershipStatus": "third_party_owned",
                "rightsEvidenceTier": "excluded_non_sponsor",
                "evidenceStatus": "verified",
                "economicShare": 0.0,
                "costShare": 0.0,
                "territory": None,
                "eligibleForValuation": False,
                "basis": f"Innovator drug owned by third party ({owner_lbl}); excluded from sponsor pipeline valuation.",
                "partner": owner_lbl,
                "sourceUrl": None,
                "accessionNumber": None,
                "disclosureDate": None,
                "relevantSection": None,
            })
            continue

        # 3. Unverified external INDUSTRY collaborator -> cannot assume 100% ownership!
        if ext_collabs:
            evaluated.append({
                "name": raw_name,
                "otherNames": other_names,
                "armRole": arm_role,
                "armLabels": arm_labels,
                "canonicalAsset": stem,
                "ownershipStatus": "partnered_unverified_split",
                "rightsEvidenceTier": "unknown_economic_rights",
                "evidenceStatus": "unverified",
                "economicShare": None,
                "costShare": None,
                "territory": None,
                "eligibleForValuation": False,
                "basis": f"External industry collaborator(s) ({', '.join(ext_collabs[:3])}) without verified economic split in registry.",
                "partner": ", ".join(ext_collabs[:3]),
                "sourceUrl": None,
                "accessionNumber": None,
                "disclosureDate": None,
                "relevantSection": None,
            })
            continue

        # 4. Sponsor's own innovator FDA NDA/BLA applicant -> proves regulatory association only, NOT 100% economic rights!
        if is_own_fda:
            evaluated.append({
                "name": raw_name,
                "otherNames": other_names,
                "armRole": arm_role,
                "armLabels": arm_labels,
                "canonicalAsset": stem,
                "ownershipStatus": "asset_association_fda_applicant",
                "rightsEvidenceTier": "verified_asset_association",
                "evidenceStatus": "unverified",
                "economicShare": None,
                "costShare": None,
                "territory": None,
                "eligibleForValuation": False,
                "basis": f"Sponsor {t.upper()} is FDA NDA/BLA applicant (proves regulatory association, not 100% unencumbered economic or cost rights).",
                "partner": None,
                "sourceUrl": None,
                "accessionNumber": None,
                "disclosureDate": None,
                "relevantSection": None,
            })
            continue

        # 5a. Sponsor investigational code prefix in intervention name/otherNames -> verified_asset_association ONLY (never 100% economic rights!)
        code_hit_form = matches_sponsor_code(t, all_forms)
        if code_hit_form:
            code_stem = None
            for cand in all_forms:
                if cand.upper().startswith(code_hit_form.upper()) or re.search(rf"(?<![A-Z0-9]){re.escape(code_hit_form.upper())}\d{{2,10}}", cand.upper()):
                    m = re.search(rf"({re.escape(code_hit_form.upper())}\d{{2,10}}[A-Z]?)", cand.upper())
                    if m:
                        code_stem = re.sub(r"\s+", "-", m.group(1).lower())
                        break
            evaluated.append({
                "name": raw_name,
                "otherNames": other_names,
                "armRole": arm_role,
                "armLabels": arm_labels,
                "canonicalAsset": code_stem or stem,
                "ownershipStatus": "asset_association_sponsor_code",
                "rightsEvidenceTier": "verified_asset_association",
                "evidenceStatus": "unverified",
                "economicShare": None,
                "costShare": None,
                "territory": None,
                "eligibleForValuation": False,
                "basis": f"Intervention matches sponsor code prefix ({code_hit_form}); proves asset association but does not verify economic rights, royalties, or cost-sharing terms.",
                "partner": None,
                "sourceUrl": None,
                "accessionNumber": None,
                "disclosureDate": None,
                "relevantSection": None,
            })
            continue

        # 5b. Sponsor code ONLY in orgStudyId -> inferred_sponsor_association ONLY (orgStudyId cannot prove economic rights!)
        code_hit_org = matches_sponsor_code(t, [org_study_id or ""])
        if code_hit_org:
            evaluated.append({
                "name": raw_name,
                "otherNames": other_names,
                "armRole": arm_role,
                "armLabels": arm_labels,
                "canonicalAsset": stem,
                "ownershipStatus": "inferred_org_study_id",
                "rightsEvidenceTier": "inferred_sponsor_association",
                "evidenceStatus": "unverified",
                "economicShare": None,
                "costShare": None,
                "territory": None,
                "eligibleForValuation": False,
                "basis": f"Association inferred only from trial orgStudyId ({org_study_id}); orgStudyId cannot prove economic rights.",
                "partner": None,
                "sourceUrl": None,
                "accessionNumber": None,
                "disclosureDate": None,
                "relevantSection": None,
            })
            continue

        # 6. Fallback: lack of verifiable ownership or economic rights -> exclude from default valuation (NEVER default 100%!)
        evaluated.append({
            "name": raw_name,
            "otherNames": other_names,
            "armRole": arm_role,
            "armLabels": arm_labels,
            "canonicalAsset": stem,
            "ownershipStatus": "unverified_ownership",
            "rightsEvidenceTier": "unknown_economic_rights",
            "evidenceStatus": "unverified",
            "economicShare": None,
            "costShare": None,
            "territory": None,
            "eligibleForValuation": False,
            "basis": "Economic rights could not be verified from primary SEC filing registry.",
            "partner": None,
            "sourceUrl": None,
            "accessionNumber": None,
            "disclosureDate": None,
            "relevantSection": None,
        })

    # Choose the best eligible intervention strictly from verified_economic_rights tier
    eligible = [
        e for e in evaluated
        if e["eligibleForValuation"] is True
        and e.get("rightsEvidenceTier") == "verified_economic_rights"
        and e.get("evidenceStatus") == "verified"
    ]
    eligible.sort(
        key=lambda e: (
            1 if e["armRole"] == "experimental" else 0,
            e.get("economicShare") or 0.0,
        ),
        reverse=True,
    )
    selected = eligible[0] if eligible else None

    # Determine trial-level rights evidence tier and exclusion reason
    tier_priority = {
        "verified_economic_rights": 4,
        "verified_asset_association": 3,
        "inferred_sponsor_association": 2,
        "unknown_economic_rights": 1,
        "excluded_non_sponsor": 0,
    }
    if selected is not None:
        trial_rights_tier = "verified_economic_rights"
        exclusion_reason = None
        exclusion_note = None
    else:
        statuses = {e["ownershipStatus"] for e in evaluated}
        if not evaluated:
            trial_rights_tier = "excluded_non_sponsor"
            exclusion_reason = "no_drug_biological_interventions"
            exclusion_note = None
        else:
            trial_rights_tier = max(
                (e.get("rightsEvidenceTier") or "excluded_non_sponsor" for e in evaluated),
                key=lambda tr: tier_priority.get(tr, 0),
            )
            if trial_rights_tier == "verified_asset_association":
                exclusion_reason = "verified_asset_association_only"
                exclusion_note = NON_ZERO_VALUE_DISCLOSURE
            elif trial_rights_tier == "inferred_sponsor_association":
                exclusion_reason = "inferred_sponsor_association_only"
                exclusion_note = NON_ZERO_VALUE_DISCLOSURE
            elif trial_rights_tier == "unknown_economic_rights":
                if "partnered_unverified_split" in statuses:
                    exclusion_reason = "partnered_unverified_split"
                else:
                    exclusion_reason = "unverified_ownership"
                exclusion_note = NON_ZERO_VALUE_DISCLOSURE
            elif "third_party_owned" in statuses:
                exclusion_reason = "third_party_owned"
                exclusion_note = None
            elif statuses <= {"excluded_active_comparator", "excluded_placebo_comparator", "excluded_background_therapy", "excluded_placeholder_class"}:
                exclusion_reason = "comparator_or_background_only"
                exclusion_note = None
            else:
                trial_rights_tier = "unknown_economic_rights"
                exclusion_reason = "unverified_ownership"
                exclusion_note = NON_ZERO_VALUE_DISCLOSURE

    return {
        "eligibleForValuation": selected is not None,
        "selected": selected,
        "trialRightsTier": trial_rights_tier,
        "exclusionReason": exclusion_reason,
        "exclusionNote": exclusion_note,
        "externalCollaborators": ext_collabs,
        "interventions": evaluated,
    }


def fetch_batch(ncts: list[str]) -> dict[str, dict]:
    q = urllib.parse.urlencode({
        "filter.ids": ",".join(ncts),
        "pageSize": str(max(len(ncts), 25)),
        "fields": CT_FIELDS,
    })
    url = "https://clinicaltrials.gov/api/v2/studies?" + q
    for attempt in range(3):
        try:
            raw = subprocess.check_output(
                ["curl", "-fsS", "--max-time", "25", url],
                text=True,
                stderr=subprocess.DEVNULL,
            )
            data = json.loads(raw)
            out = {}
            for s in data.get("studies", []):
                ps = s.get("protocolSection", {})
                nct = ps.get("identificationModule", {}).get("nctId")
                if nct:
                    out[nct] = ps
            return out
        except Exception:
            time.sleep(0.8 * (attempt + 1))
    return {}


def ensure_columns(con: sqlite3.Connection) -> None:
    cols = {r[1] for r in con.execute("PRAGMA table_info(trials)")}
    for name, typ in [
        ("lead_sponsor_class", "TEXT"),
        ("collaborators_json", "TEXT"),
        ("org_study_id", "TEXT"),
        ("arms_json", "TEXT"),
        ("interventions_detail_json", "TEXT"),
        ("ownership_audit_json", "TEXT"),
    ]:
        if name not in cols:
            con.execute(f"ALTER TABLE trials ADD COLUMN {name} {typ}")


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--db", default=str(TRI_DB))
    ap.add_argument("--pub-db", default=str(PUB_DB))
    ap.add_argument("--tickers", default="", help="Optional comma-separated tickers")
    ap.add_argument("--workers", type=int, default=6)
    ap.add_argument("--batch-size", type=int, default=25)
    ap.add_argument("--audit-only", action="store_true", help="Re-run ownership audit from cached CT.gov v2 JSON without refetching")
    ap.add_argument("--only-missing", action="store_true", help="Only process rows with NULL/empty ownership_audit_json")
    ap.add_argument("--strict", action="store_true", help="Fail non-zero without committing if any live CT.gov v2 fetch misses occur")
    args = ap.parse_args()

    t0 = time.time()
    ref_data = load_reference_data(Path(args.pub_db))
    con = sqlite3.connect(args.db)
    ensure_columns(con)

    where_clauses: list[str] = []
    params: list[str] = []
    if args.tickers.strip():
        tks = [x.strip().lower() for x in args.tickers.split(",") if x.strip()]
        ph = ",".join("?" * len(tks))
        where_clauses.append(f"lower(ticker) IN ({ph})")
        params.extend(tks)
    if args.only_missing:
        where_clauses.append("(ownership_audit_json IS NULL OR trim(ownership_audit_json) = '')")
    where_sql = f" WHERE {' AND '.join(where_clauses)}" if where_clauses else ""
    rows = con.execute(
        f"SELECT nct, ticker, sponsor, lead_sponsor_class, collaborators_json, org_study_id, arms_json, interventions_detail_json, ownership_audit_json FROM trials{where_sql} ORDER BY nct",
        params,
    ).fetchall()
    if args.only_missing and not rows:
        con.close()
        print("Done in 0.0s | total=0 fetch_miss=0 eligible=0 excluded=0 | only-missing: nothing to enrich", flush=True)
        return 0

    meta_by_nct = {r[0]: r for r in rows}
    fetched: dict[str, dict] = {}
    if not args.audit_only:
        ncts = [r[0] for r in rows]
        batches = [ncts[i : i + args.batch_size] for i in range(0, len(ncts), args.batch_size)]
        print(f"Fetching CT.gov v2 structural arms/collaborators for {len(ncts)} studies in {len(batches)} batches (workers={args.workers})...", flush=True)
        with concurrent.futures.ThreadPoolExecutor(max_workers=args.workers) as pool:
            for idx, res in enumerate(pool.map(fetch_batch, batches), 1):
                fetched.update(res)
                if idx % 20 == 0 or idx == len(batches):
                    print(f"  Batch {idx}/{len(batches)} -> {len(fetched)} studies fetched ({time.time() - t0:.1f}s)", flush=True)

    updates = []
    eligible_cnt = 0
    excl_counts: dict[str, int] = {}
    fetch_miss = 0
    for nct, ticker, sponsor, ls_cls, collab_j, org_id, arms_j, ivd_j, old_oa_j in rows:
        ps = fetched.get(nct)
        if ps is not None:
            sc = ps.get("sponsorCollaboratorsModule", {})
            lead_cls = (sc.get("leadSponsor") or {}).get("class")
            collabs = sc.get("collaborators") or []
            org_study = ((ps.get("identificationModule") or {}).get("orgStudyIdInfo") or {}).get("id")
            ai = ps.get("armsInterventionsModule", {})
            arms = ai.get("armGroups") or []
            ivs_detail = ai.get("interventions") or []
        else:
            if not args.audit_only and not arms_j and not ivd_j:
                fetch_miss += 1
            lead_cls = ls_cls
            collabs = json.loads(collab_j) if collab_j else []
            org_study = org_id
            arms = json.loads(arms_j) if arms_j else []
            ivs_detail = json.loads(ivd_j) if ivd_j else []

        audit = evaluate_trial_ownership(
            ticker=ticker,
            sponsor_name=sponsor or "",
            org_study_id=org_study,
            collaborators=collabs,
            arms=arms,
            ivs_detail=ivs_detail,
            ref_data=ref_data,
        )
        if audit["eligibleForValuation"]:
            eligible_cnt += 1
        else:
            r = audit["exclusionReason"] or "unknown"
            excl_counts[r] = excl_counts.get(r, 0) + 1

        new_vals = (
            lead_cls,
            json.dumps(collabs),
            org_study,
            json.dumps(arms),
            json.dumps(ivs_detail),
            json.dumps(audit),
        )
        if new_vals != (ls_cls, collab_j, org_id, arms_j, ivd_j, old_oa_j):
            updates.append((*new_vals, nct))

    if args.strict and not args.audit_only and fetch_miss > 0:
        import sys
        con.close()
        print(
            f"ERROR: strict ownership enrichment failed with fetch_miss={fetch_miss} of {len(rows)} row(s); database not modified.",
            file=sys.stderr,
            flush=True,
        )
        return 2

    if updates:
        con.executemany(
            """UPDATE trials
               SET lead_sponsor_class = ?,
                   collaborators_json = ?,
                   org_study_id = ?,
                   arms_json = ?,
                   interventions_detail_json = ?,
                   ownership_audit_json = ?
               WHERE nct = ?""",
            updates,
        )
        con.commit()
    con.close()
    print(
        f"Done in {time.time() - t0:.1f}s | total={len(rows)} fetch_miss={fetch_miss} eligible={eligible_cnt} excluded={len(rows)-eligible_cnt} | reasons={excl_counts}",
        flush=True,
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
