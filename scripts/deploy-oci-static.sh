#!/usr/bin/env bash
set -euo pipefail

package_path="${1:?remote package path is required}"
deploy_stamp="${2:?deployment timestamp is required}"
web_root="/usr/share/nginx/html"
current_path="${web_root}/sketchfy"
stage_path="${web_root}/.sketchfy-stage-${deploy_stamp}"
backup_path="${web_root}/sketchfy-backup-${deploy_stamp}"

case "${package_path}" in
  /tmp/sketchfy-dist-*.tgz) ;;
  *) echo "Unexpected package path" >&2; exit 2 ;;
esac

case "${deploy_stamp}" in
  *[!0-9]*|"") echo "Invalid deployment timestamp" >&2; exit 2 ;;
esac

sudo test -d "${current_path}"
sudo test ! -e "${stage_path}"
sudo test ! -e "${backup_path}"
sudo mkdir "${stage_path}"
sudo tar -xzf "${package_path}" -C "${stage_path}"
sudo test -s "${stage_path}/index.html"
sudo chown -R root:root "${stage_path}"
sudo find "${stage_path}" -type d -exec chmod 0755 {} +
sudo find "${stage_path}" -type f -exec chmod 0644 {} +

sudo mv "${current_path}" "${backup_path}"
if ! sudo mv "${stage_path}" "${current_path}"; then
  sudo mv "${backup_path}" "${current_path}"
  exit 1
fi

if ! sudo nginx -t || ! sudo systemctl reload nginx; then
  sudo mv "${current_path}" "${current_path}.failed"
  sudo mv "${backup_path}" "${current_path}"
  sudo nginx -t
  sudo systemctl reload nginx
  exit 1
fi

rm -f "${package_path}"
printf 'DEPLOYED_BACKUP=%s\n' "${backup_path}"
stat -c '%U:%G %a %y %n' "${current_path}" "${current_path}/index.html"
find "${current_path}/assets" -maxdepth 1 -type f -printf '%f\n' | sort
