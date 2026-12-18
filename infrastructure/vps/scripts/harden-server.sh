#!/usr/bin/env bash
#
# Prepares a fresh Ubuntu LTS server for CAELENS. Run on the SERVER, as root (or
# with sudo), in two stages, and never skip the check between them.
#
#   Stage 1: everything except changing how you sign in.
#     sudo DEPLOY_USER=deploy PUBKEY_FILE=/root/deploy.pub ./harden-server.sh 1
#
#   Now, from your own computer and in a NEW terminal, sign in as the deploy
#   user with your key, and run `sudo whoami`. Keep the old session open.
#
#   Stage 2: only after that worked. Turns off root login and passwords.
#     sudo ./harden-server.sh 2
#
# The split exists so a typo cannot lock you out of your own server: until you
# have proved the new way in works, the old way is still there.
#
# Optional:
#   SSH_ALLOW_FROM=203.0.113.7   only this address may reach SSH. Leave unset if
#                                your address changes; keys and Fail2ban protect it.

set -euo pipefail

[ "$(id -u)" -eq 0 ] || { echo "Run as root: sudo $0 $*" >&2; exit 1; }
. /etc/os-release
[ "${ID:-}" = "ubuntu" ] || { echo "This script is for Ubuntu. Found: ${ID:-unknown}" >&2; exit 1; }

STAGE="${1:-}"
DEPLOY_USER="${DEPLOY_USER:-deploy}"

# --------------------------------------------------------------------------
stage1() {
  : "${PUBKEY_FILE:?Set PUBKEY_FILE to a file holding your PUBLIC ssh key (the .pub file)}"
  grep -qE '^(ssh-ed25519|ssh-rsa|ecdsa-sha2-[a-z0-9]+) ' "$PUBKEY_FILE" \
    || { echo "$PUBKEY_FILE does not look like a public key." >&2; exit 1; }
  grep -q 'PRIVATE KEY' "$PUBKEY_FILE" && { echo "That is a PRIVATE key. Stop, and send the .pub file instead." >&2; exit 1; }

  export DEBIAN_FRONTEND=noninteractive

  echo "→ Updating the system"
  apt-get update -y
  apt-get upgrade -y
  apt-get install -y ca-certificates curl gnupg ufw fail2ban unattended-upgrades \
    chrony logrotate apt-listchanges jq openssl gpg rclone sysstat

  echo "→ Creating the deploy user: $DEPLOY_USER"
  if ! id "$DEPLOY_USER" >/dev/null 2>&1; then
    adduser --disabled-password --gecos "" "$DEPLOY_USER"
  fi
  install -d -m 700 -o "$DEPLOY_USER" -g "$DEPLOY_USER" "/home/$DEPLOY_USER/.ssh"
  # Appended once, not duplicated on a rerun.
  touch "/home/$DEPLOY_USER/.ssh/authorized_keys"
  while read -r key; do
    [ -n "$key" ] && ! grep -qxF "$key" "/home/$DEPLOY_USER/.ssh/authorized_keys" \
      && echo "$key" >> "/home/$DEPLOY_USER/.ssh/authorized_keys"
  done < "$PUBKEY_FILE"
  chown "$DEPLOY_USER:$DEPLOY_USER" "/home/$DEPLOY_USER/.ssh/authorized_keys"
  chmod 600 "/home/$DEPLOY_USER/.ssh/authorized_keys"
  usermod -aG sudo "$DEPLOY_USER"

  echo "→ Docker Engine and Compose"
  if ! command -v docker >/dev/null; then
    install -m 0755 -d /etc/apt/keyrings
    curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
    chmod a+r /etc/apt/keyrings/docker.asc
    echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu ${UBUNTU_CODENAME:-$VERSION_CODENAME} stable" \
      > /etc/apt/sources.list.d/docker.list
    apt-get update -y
    apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
  fi
  cat > /etc/docker/daemon.json <<'JSON'
{
  "log-driver": "json-file",
  "log-opts": { "max-size": "10m", "max-file": "5" },
  "live-restore": true,
  "userland-proxy": false,
  "no-new-privileges": true
}
JSON
  systemctl enable --now docker
  systemctl restart docker
  # The deploy user runs Docker through sudo-less group membership. That is
  # root-equivalent on this machine, which is why that user has a key and no password.
  usermod -aG docker "$DEPLOY_USER"

  echo "→ Firewall (UFW)"
  ufw --force reset >/dev/null
  ufw default deny incoming
  ufw default allow outgoing
  if [ -n "${SSH_ALLOW_FROM:-}" ]; then
    ufw allow from "$SSH_ALLOW_FROM" to any port 22 proto tcp comment 'ssh'
  else
    # `limit` allows normal use and slows anyone opening many connections.
    ufw limit 22/tcp comment 'ssh'
  fi
  # Ports 80 and 443 are NOT opened here. Docker publishes them past UFW, and
  # Nginx itself refuses everyone but Cloudflare (see cloudflare-ips.sh).
  ufw --force enable
  ufw status verbose

  echo "→ Fail2ban for SSH"
  cat > /etc/fail2ban/jail.d/caelens-sshd.local <<'CONF'
[sshd]
enabled  = true
backend  = systemd
maxretry = 4
findtime = 10m
bantime  = 1h
CONF
  systemctl enable --now fail2ban
  systemctl restart fail2ban

  echo "→ Automatic security updates"
  cat > /etc/apt/apt.conf.d/20auto-upgrades <<'CONF'
APT::Periodic::Update-Package-Lists "1";
APT::Periodic::Unattended-Upgrade "1";
APT::Periodic::AutocleanInterval "7";
CONF
  cat > /etc/apt/apt.conf.d/52caelens-unattended <<'CONF'
// Security updates only. Reboots are NOT automatic: a surprise reboot at the
// wrong moment is worse than a kernel patch that waits for you.
Unattended-Upgrade::Automatic-Reboot "false";
Unattended-Upgrade::Remove-Unused-Dependencies "true";
CONF
  systemctl enable --now unattended-upgrades

  echo "→ Time synchronisation"
  systemctl enable --now chrony
  timedatectl set-timezone UTC

  echo "→ Shared memory and kernel settings"
  cat > /etc/sysctl.d/90-caelens.conf <<'CONF'
net.ipv4.conf.all.rp_filter = 1
net.ipv4.conf.default.rp_filter = 1
net.ipv4.tcp_syncookies = 1
net.ipv4.conf.all.accept_redirects = 0
net.ipv4.conf.all.send_redirects = 0
net.ipv6.conf.all.accept_redirects = 0
kernel.dmesg_restrict = 1
CONF
  sysctl --system >/dev/null

  echo "→ Folders for the application"
  install -d -m 750 -o root -g "$DEPLOY_USER" /etc/caelens
  install -d -m 750 -o root -g "$DEPLOY_USER" /etc/caelens/ssl /etc/caelens/cloudflare
  install -d -m 750 -o "$DEPLOY_USER" -g "$DEPLOY_USER" "/home/$DEPLOY_USER/caelens"

  cat <<DONE

Stage 1 is done. SSH has NOT been changed.

Next, from your own computer, in a NEW terminal window:
    ssh $DEPLOY_USER@<server address>
    sudo whoami          # should print: root

When that works, run stage 2 here. If it does not work, do not run stage 2:
the old way in is still open, and we can fix it.
DONE
}

# --------------------------------------------------------------------------
stage2() {
  local keys="/home/$DEPLOY_USER/.ssh/authorized_keys"
  [ -s "$keys" ] || { echo "No key is installed for $DEPLOY_USER. Run stage 1 first." >&2; exit 1; }

  read -r -p "Did you sign in as $DEPLOY_USER with your key, in another window, and run sudo? Type yes: " answer
  [ "$answer" = "yes" ] || { echo "Not changing SSH." >&2; exit 1; }

  cat > /etc/ssh/sshd_config.d/99-caelens.conf <<CONF
# Written by harden-server.sh stage 2.
PermitRootLogin no
PasswordAuthentication no
KbdInteractiveAuthentication no
PubkeyAuthentication yes
AuthenticationMethods publickey
AllowUsers $DEPLOY_USER
MaxAuthTries 3
LoginGraceTime 20
MaxSessions 4
ClientAliveInterval 300
ClientAliveCountMax 2
X11Forwarding no
AllowTcpForwarding no
AllowAgentForwarding no
CONF

  # Validate before reloading. A broken file here is how people lock themselves out.
  if ! sshd -t; then
    rm -f /etc/ssh/sshd_config.d/99-caelens.conf
    echo "sshd rejected the new settings; they were removed and nothing changed." >&2
    exit 1
  fi
  # Reload keeps the session you are in. A restart can drop it.
  systemctl reload ssh
  echo "SSH is now key-only, root login is off. KEEP THIS WINDOW OPEN and test one more new sign-in before closing it."
}

case "$STAGE" in
  1) stage1 ;;
  2) stage2 ;;
  *) echo "Usage: $0 1|2   (see the comments at the top of this file)" >&2; exit 1 ;;
esac
