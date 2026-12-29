#!/usr/bin/env python3
"""Generate an electron-builder compatible latest.yml / latest-linux.yml manifest."""
import base64
import datetime
import hashlib
import os
import sys


def main() -> int:
    if len(sys.argv) != 4:
        print("usage: make-manifest.py <version> <artifact-path> <out-yml>", file=sys.stderr)
        return 2
    version, artifact, out_yml = sys.argv[1], sys.argv[2], sys.argv[3]
    h = hashlib.sha512()
    size = 0
    with open(artifact, "rb") as f:
        while True:
            chunk = f.read(1024 * 1024)
            if not chunk:
                break
            h.update(chunk)
            size += len(chunk)
    sha512_b64 = base64.b64encode(h.digest()).decode("ascii")
    name = os.path.basename(artifact)
    now = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.000Z")
    text = (
        f"version: {version}\n"
        f"files:\n"
        f"  - url: {name}\n"
        f"    sha512: {sha512_b64}\n"
        f"    size: {size}\n"
        f"path: {name}\n"
        f"sha512: {sha512_b64}\n"
        f"releaseDate: '{now}'\n"
    )
    with open(out_yml, "w", encoding="utf-8", newline="\n") as f:
        f.write(text)
    print(f"wrote {out_yml} ({name}, {size} bytes, sha512={sha512_b64})")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
