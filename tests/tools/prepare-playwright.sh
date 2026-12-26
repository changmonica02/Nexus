#!/usr/bin/env bash
# Reuse installed system libraries whenever the exact lockfile browsers launch.
# Never change Ubuntu's configured mirrors or upgrade the runner unnecessarily.
set -euo pipefail
if [ "$#" -eq 0 ]; then echo "At least one browser is required" >&2; exit 2; fi
for engine in "$@"; do
  case "$engine" in chromium|webkit|firefox) ;; *) echo "Unsupported browser: $engine" >&2; exit 2;; esac
done

echo "::group::Install lockfile-pinned browser binaries (cached when available)"
if ! timeout --kill-after=10s 180s npx --no-install playwright install "$@"; then
  echo "::error::Playwright browser installation failed or exceeded 180 seconds"
  exit 1
fi
echo "::endgroup::"

probe() {
  timeout --kill-after=5s 30s node - "$1" <<'NODE'
const { [process.argv[2]]: browserType } = require('playwright');
(async () => {
  const browser = await browserType.launch({headless: true, timeout: 15000});
  try {
    const page = await browser.newPage();
    await page.setContent('<title>Nexus browser readiness</title>');
    if (await page.title() !== 'Nexus browser readiness') throw Error('Browser readiness assertion failed');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
NODE
}

missing=()
for engine in "$@"; do
  echo "Checking $engine"
  if probe "$engine"; then
    echo "$engine ready; no system installation needed"
  else
    missing+=("$engine")
  fi
done
if [ "${#missing[@]}" -eq 0 ]; then exit 0; fi

echo "::group::Install system dependencies only for failed browser probes: ${missing[*]}"
# Preserve the runner's configured signed Ubuntu repositories. Bound individual
# network stalls; the workflow itself still enforces its configured time limit.
apt_config=/etc/apt/apt.conf.d/99nexus-playwright-ci
if [ -e "$apt_config" ]; then echo "Unexpected existing APT configuration" >&2; exit 1; fi
trap 'sudo rm -f "$apt_config"' EXIT
printf '%s\n' 'Acquire::Retries "2";' 'Acquire::http::Timeout "25";' 'Acquire::https::Timeout "25";' | sudo tee "$apt_config" >/dev/null
# Ubuntu 24.04 runners can lack the WebKit libevent runtime even when
# most browser dependencies are already present. Repair this small known
# gap first rather than immediately installing the entire WebKit stack.
if [ -r /etc/os-release ]; then
  . /etc/os-release
  if [ "${ID:-}" = ubuntu ] && [ "${VERSION_ID:-}" = 24.04 ] &&
     [[ " ${missing[*]} " == *" webkit "* ]] &&
     ! ldconfig -p | grep -F 'libevent-2.1.so.7' >/dev/null; then
    echo "Attempting targeted WebKit runtime repair"
    if sudo timeout --kill-after=10s 120s apt-get update &&
       sudo timeout --kill-after=10s 180s apt-get install -y --no-install-recommends libevent-2.1-7t64; then
      remaining=()
      for engine in "${missing[@]}"; do
        if ! probe "$engine"; then remaining+=("$engine"); fi
      done
      missing=("${remaining[@]}")
    else
      echo "::warning::Targeted runtime repair failed; falling back to Playwright dependency installer"
    fi
  fi
fi
if [ "${#missing[@]}" -gt 0 ]; then
  if ! timeout --kill-after=10s 300s npx --no-install playwright install-deps "${missing[@]}"; then
    echo "::error::Playwright system dependency installation failed or exceeded 300 seconds"
    exit 1
  fi
fi
echo "::endgroup::"

for engine in "$@"; do
  if ! probe "$engine"; then
    echo "::error::Playwright $engine still fails to launch after dependency installation"
    exit 1
  fi
done
