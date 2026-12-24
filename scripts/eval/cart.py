#!/usr/bin/env python3
"""
Cart and checkout audit: did each store give us its cart (drawer or page) and the first checkout screen,
on desktop and mobile? If not, why? (docs/superpowers/specs/2026-12-14-cart-checkout-audit-design.md)

  LAB_KEY=... python3 scripts/eval/cart.py --base https://<scanner deployment> [--only id1,id2] [--workers 2]
  python3 scripts/eval/cart.py --base ... --compare scripts/eval/runs/cart-<stamp>.json
  python3 scripts/eval/cart.py --selftest

One capture per store in cart-stores.json through POST /scan/api/lab/capture (the paid report's capture:
add to cart, cart views, checkout via Browserbase), with no AI judging: no OpenRouter tokens. Needs the lab
key (--key or LAB_KEY). Writes scripts/eval/runs/cart-<timestamp>.json.
"""
import argparse, json, os, ssl, time, urllib.parse, urllib.request, urllib.error, concurrent.futures as cf
from collections import Counter
from datetime import datetime, timezone

HERE = os.path.dirname(os.path.abspath(__file__))
ctx = ssl.create_default_context(cafile=os.environ.get("SSL_CERT_FILE") or os.environ.get("REQUESTS_CA_BUNDLE") or None)
FIELDS = ["cartView", "mobileCartView", "cartPage", "mobileCartPage", "checkout", "mobileCheckout", "cartKind", "cart", "checkoutNote", "checkoutShippingNote", "cartPageNote", "mobileCartPageNote", "mobileCheckoutNote", "captureGaps"]

def call(url, body=None, timeout=330):
    req = urllib.request.Request(url, data=json.dumps(body).encode() if body is not None else None,
                                 headers={"Content-Type": "application/json"}, method="POST" if body is not None else "GET")
    with urllib.request.urlopen(req, timeout=timeout, context=ctx) as r:
        return json.loads(r.read())

def good(d):
    """Filled cart (drawer or page) and a checkout picture, on desktop and on mobile."""
    if not d:
        return False
    return bool((d.get("cartView") or d.get("cartPage")) and (d.get("mobileCartView") or d.get("mobileCartPage")) and d.get("checkout") and d.get("mobileCheckout"))

def reasons(d, error=None):
    """One short reason per missing picture, e.g. 'checkout/desktop: blocked'."""
    if error:
        return [f"scan failed: {error[:80]}"]
    return [f"{g['area']}/{g['device']}: {g['code']}" for g in (d or {}).get("captureGaps") or []]

def scan(base, store, key, browserbase=True):
    t0 = time.time()
    try:
        q = {"key": key, **({} if browserbase else {"browserbase": "0"})}
        data = call(f"{base}/scan/api/lab/capture?{urllib.parse.urlencode(q)}", {"url": store["url"]})
        diag = data.get("diag") or {}
        # stageMs: time per capture step (ms), to find the slow step of a slow store
        return {**store, "seconds": round(time.time() - t0), "diag": {k: diag.get(k) for k in FIELDS}, "stageMs": data.get("stageMs")}
    except urllib.error.HTTPError as e:
        return {**store, "seconds": round(time.time() - t0), "error": f"{e.code} {e.read().decode()[:200]}"}
    except Exception as e:
        return {**store, "seconds": round(time.time() - t0), "error": str(e)[:300]}

def yn(v):
    return "yes" if v else "-"

def table(rows):
    print(f"{'store':<20} {'theme':<22} {'D view':<6} {'D page':<6} {'D chk':<6} {'M view':<6} {'M page':<6} {'M chk':<6} {'good':<5} reason")
    for r in rows:
        d = r.get("diag") or {}
        print(f"{r['id']:<20} {str(r.get('theme',''))[:22]:<22} {yn(d.get('cartView')):<6} {yn(d.get('cartPage')):<6} {yn(d.get('checkout')):<6} "
              f"{yn(d.get('mobileCartView')):<6} {yn(d.get('mobileCartPage')):<6} {yn(d.get('mobileCheckout')):<6} {yn(good(d)):<5} {'; '.join(reasons(d, r.get('error')))}")
    print(f"\ngood: {sum(good(r.get('diag')) for r in rows)}/{len(rows)}")
    counts = Counter(x.split(": ", 1)[-1] if not x.startswith("scan failed") else "scan failed" for r in rows for x in reasons(r.get("diag"), r.get("error")))
    for code, n in counts.most_common():
        print(f"  {n:>3} x {code}")

def compare(rows, old_path):
    old = {r["id"]: good(r.get("diag")) for r in json.load(open(old_path))["stores"]}
    for r in rows:
        if r["id"] in old and old[r["id"]] != good(r.get("diag")):
            print(f"  {r['id']}: {'good' if old[r['id']] else 'bad'} -> {'good' if good(r.get('diag')) else 'bad'}")

def selftest():
    full = {"cartView": True, "mobileCartPage": 1, "checkout": 2, "mobileCheckout": 2}
    assert good(full)
    assert not good({**full, "mobileCheckout": 0})
    assert not good({**full, "cartView": False})
    assert good({**full, "cartView": False, "cartPage": 1})
    assert not good(None)
    assert reasons({"captureGaps": [{"area": "checkout", "device": "desktop", "code": "blocked"}]}) == ["checkout/desktop: blocked"]
    assert reasons(None, "500 boom") == ["scan failed: 500 boom"]
    print("selftest ok")

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--base")
    ap.add_argument("--only", default="")
    ap.add_argument("--workers", type=int, default=2, help="Browserbase sessions are the bottleneck")
    ap.add_argument("--compare", default="")
    ap.add_argument("--key", default=os.environ.get("LAB_KEY", ""), help="lab key (default: LAB_KEY)")
    ap.add_argument("--selftest", action="store_true")
    ap.add_argument("--no-browserbase", action="store_true", help="free run: our browser only (cart steps; checkout mostly refused by Shopify)")
    ap.add_argument("--stores", default=os.path.join(HERE, "cart-stores.json"), help="store list (JSON: id, url, theme)")
    a = ap.parse_args()
    if a.selftest:
        return selftest()
    if not a.base:
        ap.error("--base is required")
    stores = json.load(open(a.stores))
    if a.only:
        keep = set(a.only.split(","))
        stores = [s for s in stores if s["id"] in keep]
    stamp = datetime.now(timezone.utc).strftime("%Y%m%d%H%M")
    print(f"{len(stores)} stores, {a.workers} at a time, against {a.base}", flush=True)
    out = []
    with cf.ThreadPoolExecutor(a.workers) as ex:
        for r in ex.map(lambda s: scan(a.base, s, a.key, not a.no_browserbase), stores):
            print(f"  {r['id']:<20} {r['seconds']:>4}s {'good' if good(r.get('diag')) else 'bad'} {r.get('error','')[:80]}", flush=True)
            out.append(r)
    print()
    table(out)
    if a.compare:
        print(f"\nchanged since {a.compare}:")
        compare(out, a.compare)
    os.makedirs(os.path.join(HERE, "runs"), exist_ok=True)
    path = os.path.join(HERE, "runs", f"cart-{stamp}.json")
    json.dump({"base": a.base, "stamp": stamp, "stores": out}, open(path, "w"), indent=1)
    print("saved", path)

if __name__ == "__main__":
    main()
