#!/bin/sh
# Cloudflare Pages build: copy ONLY the public website into dist/
# (keeps supabase/, docs/, tests, SQL and README off the live site)
set -e
rm -rf dist
mkdir dist
cp -r index.html 404.html robots.txt sitemap.xml _headers app admin legal assets content dist/
echo "Built dist/ with: $(ls dist | tr '\n' ' ')"