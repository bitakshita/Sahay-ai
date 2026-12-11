import json, pathlib
_P = pathlib.Path(__file__).parent / "data" / "tax_rules.json"
_cache = {"mtime": None, "rules": None}

def rules():
    """Load lazily and reload when the file changes, so a broken JSON edit only breaks the Tax tab, not the whole server.
    utf-8-sig: Windows Notepad often saves a BOM, which plain utf-8 cannot parse."""
    m = _P.stat().st_mtime
    if _cache["mtime"] != m:
        _cache["rules"], _cache["mtime"] = json.loads(_P.read_text(encoding="utf-8-sig")), m
    return _cache["rules"]

def _slab(slabs, income):
    tax, prev = 0.0, 0
    for upper, rate in slabs:
        top = income if upper is None else min(income, upper)
        if top > prev: tax += (top - prev) * rate
        if upper is None or income <= upper: break
        prev = upper
    return tax

def _rebate(tax, taxable, reg):
    if taxable <= reg["rebate_limit"]: return tax - min(tax, reg["rebate_max"])
    # Marginal relief: just above the limit, tax cannot exceed the income above the limit.
    if reg.get("marginal_relief"): return min(tax, taxable - reg["rebate_limit"])
    return tax

def estimate(age, pension, fd, other=0, ded_old=0):
    missing = [n for n, v in (("age", age), ("pension_annual", pension), ("fd_interest_annual", fd)) if v is None]
    if missing: return {"missing": missing}
    R = rules(); n, o, cess = R["new"], R["old"], R["cess"]
    gross, std_p = pension + fd + other, pension
    t_new = max(0, gross - min(n["std_deduction"], std_p))
    tax_new = _rebate(_slab(n["slabs"], t_new), t_new, n)
    br = "below60" if age < 60 else "60to79" if age < 80 else "80plus"
    ttb = min(fd, o["sec_80ttb_max"]) if age >= 60 else 0
    t_old = max(0, gross - min(o["std_deduction"], std_p) - ttb - ded_old)
    tax_old = _rebate(_slab(o["slabs_by_age"][br], t_old), t_old, o)
    f = lambda t, taxable: {"taxable_income": round(taxable), "tax_with_cess": round(t * (1 + cess))}
    return {"fy": R["fy"], "act": R.get("act", ""), "status": R["status"], "verified_on": R["verified_on"], "checked_on": R.get("checked_on"),
            "new_regime": f(tax_new, t_new), "old_regime": f(tax_old, t_old), "tips": R.get("tips", []),
            "assumptions": ["Illustrative only. Not considered: surcharge, advance tax, TDS already deducted, other deductions (except 80TTB on interest and the standard deduction on pension), special-rate incomes such as capital gains.",
                            "Assumes the pension is your own pension. Family pension has different standard-deduction rules.",
                            "Slab values come from data/tax_rules.json and must be checked against incometax.gov.in."],
            "official_link": "https://www.incometax.gov.in"}