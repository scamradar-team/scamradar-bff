"""Construye las imágenes web y Playwright del árbol de trabajo que se está verificando."""
import hashlib
import json

from images import load_images, output
from settings import REPOSITORY, run, write_private


def build_browser_images(state, settings, kind):
    web = REPOSITORY.parent / "scamradar-web"
    digest = hashlib.sha256()
    paths = [web / name for name in ("Dockerfile", "Dockerfile.e2e", "package.json", "package-lock.json",
                                     "playwright.config.ts", "tsconfig.json", "tsconfig.e2e.json", "index.html",
                                     "vite.config.ts", ".dockerignore")]
    for folder in ("src", "tests", "nginx", "public"):
        paths.extend(path for path in (web / folder).rglob("*") if path.is_file())
    for path in sorted(paths):
        digest.update(str(path.relative_to(web)).encode())
        digest.update(path.read_bytes())
    version = digest.hexdigest()[:16]
    base = json.loads((state / "images.lock.json").read_text())
    targets = {"web": f"scamradar-web:e2e-{version}", "browser": f"scamradar-browser:e2e-{version}"}
    common = ["docker", "build", "--provenance=false", "--platform", base["platform"]]
    run([*common, "--target", "runtime", "--build-arg", "VITE_GRAPHQL_URL=/graphql",
         "-t", targets["web"], str(web)], timeout=1200)
    run([*common, "-f", str(web / "Dockerfile.e2e"), "-t", targets["browser"], str(web)], timeout=1200)
    result = {"platform": base["platform"], "built": list(targets.values()), "images": targets,
              "web_revision": output(["git", "-C", str(web), "rev-parse", "HEAD"]),
              "web_tree_digest": digest.hexdigest(),
              "provider": "simulated", "backend": "real-kind"}
    write_private(state / "e2e-images.lock.json", json.dumps(result, indent=2))
    load_images(state, settings, kind, result)
    return result
