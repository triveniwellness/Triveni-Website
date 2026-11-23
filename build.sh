#!/bin/sh
# Cloudflare Pages build: copy ONLY the public website into dist/.
# Database code (supabase/), docs/ and README never leave GitHub.
set -e
rm -rf dist
mkdir -p dist
cp -r index.html app admin legal assets content _headers robots.txt sitemap.xml dist/
echo "Built dist/ with: $(ls dist | tr '\n' ' ')"