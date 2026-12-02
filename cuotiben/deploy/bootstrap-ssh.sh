#!/usr/bin/env bash
set -euo pipefail

if [ "$(id -u)" -ne 0 ]; then
  echo "请用 root 运行：sudo bash /root/ssh.sh"
  exit 1
fi

KEY='ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIA8BEZtNMucTEkUhgO/ZI8jfIY5h/hIV8ljHcHIctcMG cuotiben-deploy'

mkdir -p /root/.ssh
chmod 700 /root/.ssh
touch /root/.ssh/authorized_keys
grep -qxF "$KEY" /root/.ssh/authorized_keys || echo "$KEY" >> /root/.ssh/authorized_keys
chmod 600 /root/.ssh/authorized_keys

if grep -qE '^#?PermitRootLogin' /etc/ssh/sshd_config; then
  sed -i 's/^#\?PermitRootLogin.*/PermitRootLogin prohibit-password/' /etc/ssh/sshd_config
else
  echo 'PermitRootLogin prohibit-password' >> /etc/ssh/sshd_config
fi
grep -q '^PubkeyAuthentication' /etc/ssh/sshd_config || echo 'PubkeyAuthentication yes' >> /etc/ssh/sshd_config

systemctl reload ssh 2>/dev/null || systemctl reload sshd 2>/dev/null || true
if command -v restorecon >/dev/null 2>&1; then
  restorecon -R /root/.ssh || true
fi

echo "SSH_BOOTSTRAP_OK"
echo "key_count=$(grep -c cuotiben-deploy /root/.ssh/authorized_keys)"
sshd -T 2>/dev/null | grep -E 'permitrootlogin|pubkeyauthentication' || true
