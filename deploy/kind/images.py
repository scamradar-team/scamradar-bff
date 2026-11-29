"""Construcción desde revisiones Git y carga de imágenes locales versionadas en kind."""
import io
import json
import subprocess
import tarfile
from settings import REPOSITORY, run, write_private

INFRASTRUCTURE = {
    "postgres:16-alpine": "postgres:16-alpine@sha256:cf78e76683b9ca8c5733cbbdce6c9262b45b6767934dd0a95e671f9a0fc20685",
    "postgres:17-alpine": "postgres:17-alpine@sha256:f9cf3e1f0066f0eb0c48707d864f0ac5941e9ff454a072077d97a4d278d07d73",
    "rabbitmq:4.1-alpine": "rabbitmq:4.1-alpine@sha256:fcd602f88d39dc36862b93d1e2bb7ad7a5e7277fde66c2fd697fe213f2c1ebec",
    "python:3.12-slim": "python:3.12-slim@sha256:2f17fc044b579bab302c2e8054d3a686e2cb9a83de48e70534b94cd8ebbe06a9",
}


def output(command):
    return run(command, capture_output=True, text=True).stdout.strip()


def build_images(state, source_ref="origin/main"):
    architecture = output(["docker", "version", "--format", "{{.Server.Arch}}"])
    platform = "linux/" + {"aarch64": "arm64", "x86_64": "amd64"}.get(architecture, architecture)
    if platform not in ("linux/arm64", "linux/amd64"):
        raise ValueError("La plataforma Docker no está soportada por esta guía kind.")
    mapping, sources, built = dict(INFRASTRUCTURE), {}, []
    for name in ("analysis", "reports", "tracking", "investigator", "bff"):
        repository = REPOSITORY.parent / f"scamradar-{name}"
        revision = output(["git", "-C", str(repository), "rev-parse", f"{source_ref}^{{commit}}"])
        context = state / "sources" / name / revision
        if not context.exists():
            data = subprocess.check_output(["git", "-C", str(repository), "archive", revision])
            context.mkdir(parents=True)
            with tarfile.open(fileobj=io.BytesIO(data)) as archive:
                archive.extractall(context, filter="data")
        tag = f"scamradar-{name}:kind-{revision[:12]}"
        run(["docker", "build", "--provenance=false", "--platform", platform, "-t", tag, str(context)], timeout=1200)
        mapping[f"scamradar-{name}:latest"] = tag
        sources[name] = {"revision": revision, "image": tag,
                         "imageId": output(["docker", "image", "inspect", tag, "--format", "{{.Id}}"])}
        built.append(tag)
    lock = {"platform": platform, "sources": sources, "mapping": mapping, "built": built}
    write_private(state / "images.lock.json", json.dumps(lock, indent=2))
    return lock


def load_images(state, settings, kind, lock):
    archive = state / "images.tar"
    try:
        run(["docker", "image", "save", "--platform", lock["platform"],
             "--output", str(archive), *lock["built"]], timeout=600)
        run([kind, "load", "image-archive", str(archive), "--name", settings["cluster"]], timeout=600)
    finally:
        archive.unlink(missing_ok=True)
